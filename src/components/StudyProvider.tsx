'use client'

// StudyProvider: the single React state tree for the whole app (blueprint
// Section 4.3). EVERY mutation - add, edit, delete, goal change, restore,
// demo seed, card create/edit/delete, card review, focus prefs, theme -
// follows the same flow: validate -> write to localStorage -> notify the
// store -> the recalculate engine recomputes every derived metric -> history,
// dashboard, alerts, cards, XP and badges re-render in the same tick. Nothing
// derived is ever stored or cached across mutations.
//
// localStorage is read through useSyncExternalStore (the idiomatic external
// store API): no hydration mismatch, cross-tab sync for free, and writes
// notify subscribed components explicitly. The core never makes a network
// call (guardrail #1) - only the Settings backup panel and the coach panels
// talk to the optional API routes.

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'
import type {
  CardFormErrors,
  CardFormValues,
  CardRating,
  Flashcard,
  SessionFormErrors,
  SessionFormValues,
  SessionRecord,
  StudyData,
  SubjectProfile,
  SyllabusTopic,
  Theme,
} from '@/lib/types'
import {
  SUBJECT_COLOR_RE,
  validateBreakMinutes,
  validateCardForm,
  validateFocusMinutes,
  validateGoalHours,
  validateReminderTime,
  validateSessionForm,
  validateSubjectGoal,
  withCardTimestamps,
  withTimestamps,
} from '@/lib/validation'
import { todayStr } from '@/lib/week'
import { computeDashboard, type DashboardData } from '@/lib/engine'
import {
  STORAGE_KEY,
  clearStudyData,
  emptySnapshot,
  parseStudyData,
  saveStudyData,
} from '@/lib/storage'
import { buildDemoData } from '@/lib/demo'
import { isDue, newCardSchedule, reviewCard as applyReview, sortDueFirst } from '@/lib/srs'
import { subjectKey } from '@/lib/subjects'
import { computeBadgeList, computeXp, levelFor, type LevelInfo } from '@/lib/gamification'
import type { BadgeDef } from '@/lib/badges'

export interface MutationResult {
  ok: boolean
  errors?: SessionFormErrors
}

export interface CardMutationResult {
  ok: boolean
  errors?: CardFormErrors
}

interface StudyContextValue {
  hydrated: boolean
  data: StudyData
  today: string
  dashboard: DashboardData
  storageError: string | null
  addRecord: (values: SessionFormValues, source?: 'manual' | 'timer') => MutationResult
  updateRecord: (id: string, values: SessionFormValues) => MutationResult
  deleteRecord: (id: string) => void
  /** Undo path: re-insert the EXACT record a delete removed (id intact). */
  restoreRecord: (record: SessionRecord) => void
  setWeeklyGoalHours: (hours: number) => { ok: boolean; error?: string }
  setExamDate: (date: string | null) => void
  setFocusPrefs: (focusMinutes: number, breakMinutes: number) => { ok: boolean; error?: string }
  setTheme: (theme: Theme) => void
  /** Wave 3: daily study reminder (on/off + 'HH:MM' time). */
  setReminder: (enabled: boolean, time: string) => { ok: boolean; error?: string }
  /**
   * Wave 3: bulk session import (CSV). Validates every row through the SAME
   * form rule table, commits once. Rows that fail validation are skipped and
   * counted, never partially written.
   */
  importRecords: (rows: SessionFormValues[]) => { added: number; skipped: number }
  clearAll: () => void
  loadDemoData: () => void
  replaceAll: (data: StudyData) => void
  knownSubjects: string[]
  // Wave 2 (schema v3): subject profiles + syllabus tracker.
  upsertSubjectProfile: (
    subject: string,
    patch: { color?: string; weeklyGoalMinutes?: number | null }
  ) => { ok: boolean; error?: string }
  addTopic: (subject: string, title: string) => { ok: boolean; error?: string }
  toggleTopic: (id: string) => void
  deleteTopic: (id: string) => void
  // Pro tier: flashcards + spaced repetition.
  flashcards: Flashcard[]
  dueCards: Flashcard[]
  addCard: (values: CardFormValues) => CardMutationResult
  updateCard: (id: string, values: CardFormValues) => CardMutationResult
  deleteCard: (id: string) => void
  /** Undo path: re-insert the EXACT card a delete removed (SM-2 state intact). */
  restoreCard: (card: Flashcard) => void
  reviewCard: (id: string, rating: CardRating) => void
  // Pro tier: gamification.
  xp: number
  levelInfo: LevelInfo
  badges: BadgeDef[]
}

const StudyContext = createContext<StudyContextValue | null>(null)

const subscribeNothing = () => () => {}

// ---- the external store: one localStorage key, explicit notifications ----

const storeListeners = new Set<() => void>()

function subscribeStore(callback: () => void): () => void {
  storeListeners.add(callback)
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === STORAGE_KEY) callback()
  }
  window.addEventListener('storage', onStorage)
  return () => {
    storeListeners.delete(callback)
    window.removeEventListener('storage', onStorage)
  }
}

function getStoreSnapshot(): string {
  return window.localStorage.getItem(STORAGE_KEY) ?? emptySnapshot()
}

function getServerStoreSnapshot(): string {
  return emptySnapshot()
}

function notifyStore(): void {
  for (const listener of storeListeners) listener()
}

export function StudyProvider({ children }: { children: React.ReactNode }) {
  // The whole snapshot, re-read from the source of truth after every change.
  const raw = useSyncExternalStore(subscribeStore, getStoreSnapshot, getServerStoreSnapshot)
  const data = useMemo(() => parseStudyData(raw), [raw])

  // "Are we on the client with the real snapshot?" - resolved by React
  // automatically after hydration, no manual effect needed.
  const hydrated = useSyncExternalStore(
    subscribeNothing,
    () => true,
    () => false
  )

  // The live local date, recomputed on hydration and every 30 s so a session
  // left open over midnight rolls the window. Prerender never computes a date:
  // the server render sees hydrated=false, so this memo only runs on the
  // client (no unstable-current-time value during static generation).
  const [todayTick, setTodayTick] = useState(0)
  const today = useMemo(() => {
    void todayTick // deliberate dependency: recomputes "today" when the tick advances
    return hydrated ? todayStr() : ''
  }, [hydrated, todayTick])

  useEffect(() => {
    const interval = setInterval(() => setTodayTick((t) => t + 1), 30_000)
    return () => clearInterval(interval)
  }, [])

  const [storageError, setStorageError] = useState<string | null>(null)
  const storageErrorTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  // The freshest snapshot for LATE mutations (the toast Undo runs seconds after
  // the delete; its closure would otherwise still hold the pre-delete data and
  // wrongly think the record "exists again"). Same ref idiom the Focus page
  // uses for addRecord.
  const dataRef = useRef(data)
  useEffect(() => {
    dataRef.current = data
  })

  const surfaceStorageError = useCallback((message: string) => {
    setStorageError(message)
    if (storageErrorTimer.current) clearTimeout(storageErrorTimer.current)
    storageErrorTimer.current = setTimeout(() => setStorageError(null), 6000)
  }, [])

  /** Write-then-notify: storage is the source of truth, state mirrors it. */
  const commit = useCallback(
    (next: StudyData): boolean => {
      const result = saveStudyData(next)
      if (!result.ok) {
        surfaceStorageError(result.error ?? 'Could not save your data.')
        return false
      }
      notifyStore()
      return true
    },
    [surfaceStorageError]
  )

  const addRecord = useCallback(
    (values: SessionFormValues, source?: 'manual' | 'timer'): MutationResult => {
      const errors = validateSessionForm(values, today)
      if (Object.keys(errors).length > 0) return { ok: false, errors }
      const now = new Date().toISOString()
      const record: SessionRecord = {
        id: crypto.randomUUID(),
        date: values.date,
        subject: values.subject.trim(),
        minutes: Number(values.minutes),
        confidence: Number(values.confidence),
        createdAt: now,
        updatedAt: now,
        ...(source ? { source } : {}),
      }
      const next: StudyData = { ...data, records: [record, ...data.records] }
      return { ok: commit(next), errors }
    },
    [commit, data, today]
  )

  const updateRecord = useCallback(
    (id: string, values: SessionFormValues): MutationResult => {
      const errors = validateSessionForm(values, today)
      if (Object.keys(errors).length > 0) return { ok: false, errors }
      const records = data.records.map((r) => {
        if (r.id !== id) return r
        return {
          ...r,
          date: values.date,
          subject: values.subject.trim(),
          minutes: Number(values.minutes),
          confidence: Number(values.confidence),
          updatedAt: new Date().toISOString(),
        }
      })
      return { ok: commit({ ...data, records }), errors }
    },
    [commit, data, today]
  )

  const deleteRecord = useCallback(
    (id: string) => {
      commit({ ...data, records: data.records.filter((r) => r.id !== id) })
    },
    [commit, data]
  )

  const restoreRecord = useCallback(
    (record: SessionRecord) => {
      // Undo runs late (toast click): read the CURRENT snapshot, not the one
      // captured when the delete happened.
      const current = dataRef.current
      if (current.records.some((r) => r.id === record.id)) return
      commit({ ...current, records: [record, ...current.records] })
    },
    [commit]
  )

  const setWeeklyGoalHours = useCallback(
    (hours: number) => {
      const error = validateGoalHours(hours)
      if (error) return { ok: false, error }
      const rounded = Math.round(hours)
      const next: StudyData = { ...data, settings: { ...data.settings, weeklyGoalHours: rounded } }
      const ok = commit(next)
      return { ok, error: undefined }
    },
    [commit, data]
  )

  const setExamDate = useCallback(
    (date: string | null) => {
      commit({ ...data, settings: { ...data.settings, examDate: date } })
    },
    [commit, data]
  )

  const setFocusPrefs = useCallback(
    (focusMinutes: number, breakMinutes: number) => {
      const focusError = validateFocusMinutes(focusMinutes)
      if (focusError) return { ok: false, error: focusError }
      const breakError = validateBreakMinutes(breakMinutes)
      if (breakError) return { ok: false, error: breakError }
      const next: StudyData = {
        ...data,
        settings: { ...data.settings, focusMinutes, breakMinutes },
      }
      const ok = commit(next)
      return { ok, error: undefined }
    },
    [commit, data]
  )

  const setTheme = useCallback(
    (theme: Theme) => {
      commit({ ...data, settings: { ...data.settings, theme } })
    },
    [commit, data]
  )

  // Wave 3: the daily study reminder. The time is always stored together with
  // the switch so re-enabling keeps the chosen hour.
  const setReminder = useCallback(
    (enabled: boolean, time: string): { ok: boolean; error?: string } => {
      const error = validateReminderTime(time)
      if (error) return { ok: false, error }
      const next: StudyData = {
        ...data,
        settings: { ...data.settings, reminderEnabled: enabled, reminderTime: time },
      }
      const ok = commit(next)
      return ok ? { ok: true } : { ok: false, error: 'Could not save right now.' }
    },
    [commit, data]
  )

  // Wave 3: CSV import. One commit for the whole batch, every row validated by
  // the same table the form uses (a row with a future date or bad minutes is
  // skipped with a reason, it never blocks the rest).
  const importRecords = useCallback(
    (rows: SessionFormValues[]): { added: number; skipped: number } => {
      const now = new Date().toISOString()
      const fresh: SessionRecord[] = []
      let skipped = 0
      for (const values of rows) {
        if (Object.keys(validateSessionForm(values, today)).length > 0) {
          skipped++
          continue
        }
        fresh.push({
          id: crypto.randomUUID(),
          date: values.date,
          subject: values.subject.trim(),
          minutes: Number(values.minutes),
          confidence: Number(values.confidence),
          createdAt: now,
          updatedAt: now,
          source: 'manual',
        })
      }
      if (fresh.length === 0) return { added: 0, skipped }
      const ok = commit({ ...data, records: [...fresh, ...data.records] })
      return ok ? { added: fresh.length, skipped } : { added: 0, skipped: rows.length }
    },
    [commit, data, today]
  )

  const clearAll = useCallback(() => {
    clearStudyData()
    // "Clear all data" means ALL app data: the satellite keys (timer, plan,
    // coach chat) are wiped too, not just the study snapshot.
    try {
      const doomed: string[] = []
      for (let i = 0; i < window.localStorage.length; i++) {
        const key = window.localStorage.key(i)
        if (key && key.startsWith('studysprint.')) doomed.push(key)
      }
      for (const key of doomed) window.localStorage.removeItem(key)
    } catch {
      // Best-effort - the main snapshot is already cleared.
    }
    notifyStore()
    // Let any in-memory caches (e.g. the coach chat store) reset themselves.
    try {
      window.dispatchEvent(new Event('studysprint:cleared'))
    } catch {
      // Event dispatch is best-effort too.
    }
  }, [])

  const loadDemoData = useCallback(() => {
    // Demo data replaces everything so the dashboard matches the hand-computed
    // dataset exactly (clearly fictional - blueprint rule 4).
    commit(buildDemoData(today))
  }, [commit, today])

  const replaceAll = useCallback(
    (incoming: StudyData) => {
      // Restore path: defensive timestamps, then the same storage wrapper.
      const records = incoming.records.map((r) => withTimestamps(r))
      const flashcards = incoming.flashcards.map((c) => withCardTimestamps(c))
      commit({ ...incoming, records, flashcards })
    },
    [commit]
  )

  // ---- Wave 2 (schema v3): subject profiles + syllabus mutations ----

  const upsertSubjectProfile = useCallback(
    (
      subject: string,
      patch: { color?: string; weeklyGoalMinutes?: number | null }
    ): { ok: boolean; error?: string } => {
      const name = subject.trim()
      if (!name) return { ok: false, error: 'Please enter a subject.' }
      if (patch.color !== undefined && !SUBJECT_COLOR_RE.test(patch.color)) {
        return { ok: false, error: 'Pick one of the preset colors.' }
      }
      if (
        patch.weeklyGoalMinutes !== undefined &&
        validateSubjectGoal(patch.weeklyGoalMinutes) !== null
      ) {
        return { ok: false, error: 'Set a weekly subject goal between 15 minutes and 168 hours.' }
      }
      const key = subjectKey(name)
      const existing = data.subjects.find((p) => p.key === key)
      const profile: SubjectProfile = {
        key,
        name,
        color: patch.color ?? existing?.color ?? '#4f46e5',
        weeklyGoalMinutes:
          patch.weeklyGoalMinutes !== undefined
            ? (patch.weeklyGoalMinutes as number | null)
            : (existing?.weeklyGoalMinutes ?? null),
      }
      const subjects = [...data.subjects.filter((p) => p.key !== key), profile]
      const ok = commit({ ...data, subjects })
      return ok ? { ok: true } : { ok: false, error: 'Could not save right now.' }
    },
    [commit, data]
  )

  const addTopic = useCallback(
    (subject: string, title: string): { ok: boolean; error?: string } => {
      const name = subject.trim()
      const text = title.trim()
      if (!name) return { ok: false, error: 'Please enter a subject.' }
      if (!text) return { ok: false, error: 'Please name the chapter.' }
      if (text.length > 200) return { ok: false, error: 'Keep chapter names under 200 characters.' }
      const now = new Date().toISOString()
      const topic: SyllabusTopic = {
        id: crypto.randomUUID(),
        subject: name,
        title: text,
        done: false,
        createdAt: now,
        completedAt: null,
      }
      const ok = commit({ ...data, topics: [topic, ...data.topics] })
      return ok ? { ok: true } : { ok: false, error: 'Could not save right now.' }
    },
    [commit, data]
  )

  const toggleTopic = useCallback(
    (id: string) => {
      const now = new Date().toISOString()
      const topics = data.topics.map((t) =>
        t.id === id ? { ...t, done: !t.done, completedAt: t.done ? null : now } : t
      )
      commit({ ...data, topics })
    },
    [commit, data]
  )

  const deleteTopic = useCallback(
    (id: string) => {
      commit({ ...data, topics: data.topics.filter((t) => t.id !== id) })
    },
    [commit, data]
  )

  // ---- Pro tier: flashcard mutations (same validate->commit->notify flow) ----

  const addCard = useCallback(
    (values: CardFormValues): CardMutationResult => {
      const errors = validateCardForm(values)
      if (Object.keys(errors).length > 0) return { ok: false, errors }
      const now = new Date().toISOString()
      const card: Flashcard = {
        id: crypto.randomUUID(),
        subject: values.subject.trim(),
        front: values.front.trim(),
        back: values.back.trim(),
        ...newCardSchedule(today),
        createdAt: now,
        updatedAt: now,
      }
      const ok = commit({ ...data, flashcards: [card, ...data.flashcards] })
      return { ok, errors }
    },
    [commit, data, today]
  )

  const updateCard = useCallback(
    (id: string, values: CardFormValues): CardMutationResult => {
      const errors = validateCardForm(values)
      if (Object.keys(errors).length > 0) return { ok: false, errors }
      const flashcards = data.flashcards.map((c) =>
        c.id === id
          ? {
              ...c,
              subject: values.subject.trim(),
              front: values.front.trim(),
              back: values.back.trim(),
              updatedAt: new Date().toISOString(),
            }
          : c
      )
      const ok = commit({ ...data, flashcards })
      return { ok, errors }
    },
    [commit, data]
  )

  const deleteCard = useCallback(
    (id: string) => {
      commit({ ...data, flashcards: data.flashcards.filter((c) => c.id !== id) })
    },
    [commit, data]
  )

  const restoreCard = useCallback(
    (card: Flashcard) => {
      // Undo runs late: read the CURRENT snapshot. Review-log entries were
      // never touched by deleteCard, so history stays honest either way.
      const current = dataRef.current
      if (current.flashcards.some((c) => c.id === card.id)) return
      commit({ ...current, flashcards: [card, ...current.flashcards] })
    },
    [commit]
  )

  const reviewCard = useCallback(
    (id: string, rating: CardRating) => {
      const card = data.flashcards.find((c) => c.id === id)
      if (!card) return
      const now = new Date().toISOString()
      const updated = applyReview(card, rating, today)
      const flashcards = data.flashcards.map((c) => (c.id === id ? updated : c))
      const review = {
        id: crypto.randomUUID(),
        cardId: id,
        subject: card.subject,
        rating,
        date: today,
        createdAt: now,
      }
      commit({ ...data, flashcards, reviews: [review, ...data.reviews] })
    },
    [commit, data, today]
  )

  // ---- the recalculate engine + Pro derivations ----

  // The recalculate engine: recomputed from ALL records on every mutation
  // (and whenever "today" rolls over). The dashboard never sees a filtered list.
  const dashboard = useMemo(
    () => computeDashboard(data.records, data.settings, today),
    [data.records, data.settings, today]
  )

  const knownSubjects = useMemo(() => {
    const names = new Map<string, string>()
    for (const r of dashboard.sortedRecords) {
      const key = r.subject.trim().toLowerCase()
      if (!names.has(key)) names.set(key, r.subject.trim())
    }
    for (const c of data.flashcards) {
      const key = c.subject.trim().toLowerCase()
      if (!names.has(key)) names.set(key, c.subject.trim())
    }
    for (const t of data.topics) {
      const key = t.subject.trim().toLowerCase()
      if (!names.has(key)) names.set(key, t.subject.trim())
    }
    for (const p of data.subjects) {
      if (!names.has(p.key)) names.set(p.key, p.name)
    }
    return [...names.values()].sort((a, b) => a.localeCompare(b))
  }, [dashboard.sortedRecords, data.flashcards, data.topics, data.subjects])

  // SM-2 queue: everything due (or overdue), worst first.
  const dueCards = useMemo(
    () => sortDueFirst(data.flashcards.filter((c) => isDue(c, today))),
    [data.flashcards, today]
  )

  // XP / level / badges: recomputed on every mutation like everything else.
  const xp = useMemo(() => computeXp(data.records, data.reviews), [data.records, data.reviews])
  const levelInfo = useMemo(() => levelFor(xp), [xp])
  const badges = useMemo(
    () => computeBadgeList(data.records, data.reviews, dashboard, data.flashcards),
    [data.records, data.reviews, dashboard, data.flashcards]
  )

  // Apply the theme class to <html>. Runs after hydration only, and mirrors
  // the inline head script that prevents a flash of the wrong theme.
  useEffect(() => {
    if (!hydrated) return
    const root = document.documentElement
    const wantDark = data.settings.theme === 'dark'
    root.classList.toggle('dark', wantDark)
    root.style.colorScheme = wantDark ? 'dark' : 'light'
  }, [hydrated, data.settings.theme])

  const value: StudyContextValue = {
    hydrated,
    data,
    today,
    dashboard,
    storageError,
    addRecord,
    updateRecord,
    deleteRecord,
    restoreRecord,
    setWeeklyGoalHours,
    setExamDate,
    setFocusPrefs,
    setTheme,
    setReminder,
    importRecords,
    clearAll,
    loadDemoData,
    replaceAll,
    knownSubjects,
    upsertSubjectProfile,
    addTopic,
    toggleTopic,
    deleteTopic,
    flashcards: data.flashcards,
    dueCards,
    addCard,
    updateCard,
    deleteCard,
    restoreCard,
    reviewCard,
    xp,
    levelInfo,
    badges,
  }

  return <StudyContext.Provider value={value}>{children}</StudyContext.Provider>
}

export function useStudy(): StudyContextValue {
  const ctx = useContext(StudyContext)
  if (!ctx) throw new Error('useStudy must be used inside StudyProvider')
  return ctx
}
