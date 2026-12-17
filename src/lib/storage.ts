// The storage wrapper (blueprint Section 4.2 / 5.2). Exactly one job: persist
// the whole StudyData object under ONE localStorage key. Every access is
// wrapped in try/catch with a friendly quota message. Guest mode never makes a
// network call - this file is the single source of truth for all mandatory
// features.
//
// Schema v2 migration: a v1 snapshot (sessions only, no cards/reviews, no
// Pro settings) is transparently upgraded on load with empty card data and the
// default Pomodoro/theme settings. The upgrade is additive - records and
// settings a v1 user already has are never touched. The key name stays
// 'studysprint.v1' so existing installs (and cross-tab listeners) keep working.
//
// The React layer reads localStorage through useSyncExternalStore (the
// idiomatic external-store API): the server sees an empty snapshot, the client
// hydrates from the real one, cross-tab "storage" events stay in sync, and
// writes notify the store explicitly.

import type {
  CardReview,
  Flashcard,
  SessionRecord,
  Settings,
  StudyData,
  SubjectProfile,
  SyllabusTopic,
} from './types.ts'
import {
  defaultSettings,
  REMINDER_TIME_RE,
  validateCardStructure,
  validateRecordStructure,
  validateReviewStructure,
  validateSubjectProfileStructure,
  validateTopicStructure,
  withCardTimestamps,
  withSubjectProfile,
  withTimestamps,
  withTopicTimestamps,
} from './validation.ts'

export const STORAGE_KEY = 'studysprint.v1'
export const QUOTA_MESSAGE = 'Storage is full - export a backup and remove old records.'

export function emptyStudyData(): StudyData {
  return {
    schemaVersion: 3,
    settings: defaultSettings(),
    records: [],
    flashcards: [],
    reviews: [],
    subjects: [],
    topics: [],
  }
}

const EMPTY_JSON = JSON.stringify(emptyStudyData())

export function emptySnapshot(): string {
  return EMPTY_JSON
}

/**
 * Parse and sanitize a raw JSON snapshot. Corrupt or structurally-broken
 * records/cards/reviews/profiles/topics are dropped defensively (a single bad
 * entry must never brick the app) and settings are clamped to valid ranges.
 * The result is ALWAYS a full v3 snapshot - v1 and v2 inputs are migrated
 * forward here.
 */
export function parseStudyData(raw: string | null): StudyData {
  if (!raw) return emptyStudyData()
  try {
    const parsed = JSON.parse(raw) as Partial<StudyData>

    // Structural sanitization only: corrupt records are dropped, but no
    // current-time dependency is introduced (a far-future sentinel disables
    // the future-date rule - that rule is enforced at the form and API entry
    // points, not on load, and legit snapshots can never contain future dates).
    const records = Array.isArray(parsed.records)
      ? parsed.records
          .map((r) =>
            typeof r === 'object' && r !== null ? withTimestamps(r as Partial<SessionRecord>) : null
          )
          .filter(
            (r): r is SessionRecord =>
              r !== null && validateRecordStructure(r, '9999-12-31') === null
          )
      : []

    // Cards and reviews: same defensive treatment. Due dates in the future are
    // fine (that is SM-2 scheduling), so the far-future sentinel is not used
    // here - only shape.
    const flashcards = Array.isArray(parsed.flashcards)
      ? parsed.flashcards
          .map((c) =>
            typeof c === 'object' && c !== null && validateCardStructure(c) === null
              ? withCardTimestamps(c as Partial<Flashcard>)
              : null
          )
          .filter((c): c is Flashcard => c !== null)
      : []

    const reviews = Array.isArray(parsed.reviews)
      ? parsed.reviews
          .filter((v) => typeof v === 'object' && v !== null)
          .map((v) => {
            const rv = v as Partial<CardReview>
            return {
              id: String(rv.id),
              cardId: String(rv.cardId),
              subject: String(rv.subject),
              rating: rv.rating,
              date: String(rv.date),
              createdAt: typeof rv.createdAt === 'string' ? rv.createdAt : new Date().toISOString(),
            } as CardReview
          })
          .filter((v) => validateReviewStructure(v, '9999-12-31') === null)
      : []

    // Wave 2 (v3): subject profiles and syllabus topics. Same defensive
    // treatment - one bad entry is dropped, the rest survive. Duplicate
    // profile keys collapse last-wins (the freshest casing/color survives).
    const profileMap = new Map<string, SubjectProfile>()
    if (Array.isArray(parsed.subjects)) {
      for (const p of parsed.subjects) {
        if (typeof p !== 'object' || p === null) continue
        if (validateSubjectProfileStructure(p) !== null) continue
        const profile = withSubjectProfile(p as Partial<SubjectProfile>)
        profileMap.set(profile.key, profile)
      }
    }
    const subjects = [...profileMap.values()]

    const topics = Array.isArray(parsed.topics)
      ? parsed.topics
          .filter(
            (t) =>
              typeof t === 'object' &&
              t !== null &&
              validateTopicStructure(t) === null &&
              validateTopicStructure(withTopicTimestamps(t as Partial<SyllabusTopic>)) === null
          )
          .map((t) => withTopicTimestamps(t as Partial<SyllabusTopic>))
      : []

    const settings: Partial<Settings> =
      typeof parsed.settings === 'object' && parsed.settings !== null
        ? parsed.settings
        : defaultSettings()
    const goal = Number(settings.weeklyGoalHours)
    const exam =
      typeof settings.examDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(settings.examDate)
        ? settings.examDate
        : null
    const focus = Number(settings.focusMinutes)
    const brk = Number(settings.breakMinutes)
    // Wave 3: reminder fields are carried through when present and valid -
    // a reminder set on one machine survives reloads and restores intact.
    const reminderEnabled =
      typeof settings.reminderEnabled === 'boolean' ? settings.reminderEnabled : undefined
    const reminderTime =
      typeof settings.reminderTime === 'string' && REMINDER_TIME_RE.test(settings.reminderTime)
        ? settings.reminderTime
        : undefined

    return {
      schemaVersion: 3,
      settings: {
        weeklyGoalHours: Number.isInteger(goal) && goal >= 1 && goal <= 168 ? goal : 10,
        examDate: exam,
        focusMinutes: Number.isInteger(focus) && focus >= 1 && focus <= 120 ? focus : 25,
        breakMinutes: Number.isInteger(brk) && brk >= 1 && brk <= 60 ? brk : 5,
        theme: settings.theme === 'dark' ? 'dark' : 'light',
        ...(reminderEnabled !== undefined ? { reminderEnabled } : {}),
        ...(reminderTime !== undefined ? { reminderTime } : {}),
      },
      records,
      flashcards,
      reviews,
      subjects,
      topics,
    }
  } catch {
    return emptyStudyData()
  }
}

/**
 * Save the whole snapshot. Returns a quota-safe result so the UI can surface
 * the friendly message instead of throwing.
 */
export function saveStudyData(data: StudyData): { ok: boolean; error?: string } {
  if (typeof window === 'undefined') return { ok: false }
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data))
    return { ok: true }
  } catch {
    return { ok: false, error: QUOTA_MESSAGE }
  }
}

/** Remove everything (Settings > Clear all data). */
export function clearStudyData(): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.removeItem(STORAGE_KEY)
  } catch {
    // Nothing else to do; the key simply stays.
  }
}
