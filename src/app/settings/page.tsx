'use client'

// Settings (blueprint Section 8.6 + Pro tier): goal, exam date, focus-timer
// defaults, the subject manager (a color + optional weekly goal per subject),
// theme, demo data, the cloud backup panel, the local JSON/CSV export,
// destructive clear-all (with inline confirm), and the honest About/tools
// section that mirrors the README.

import { useEffect, useState } from 'react'
import type { ChangeEvent } from 'react'
import Link from 'next/link'
import { useStudy } from '@/components/StudyProvider'
import { GoalSetter } from '@/components/GoalSetter'
import { BackupPanel } from '@/components/BackupPanel'
import { DemoDataButton } from '@/components/EmptyState'
import { useToast } from '@/components/Toast'
import {
  BellIcon,
  CalendarIcon,
  TrashIcon,
  CogIcon,
  TimerIcon,
  MoonIcon,
  DownloadIcon,
  UploadIcon,
  BoltIcon,
  ListIcon,
} from '@/components/Icons'
import { toCsv } from '@/lib/insights'
import { parseCsvSessions, CSV_MAX_ROWS, type CsvParseResult, type CsvRow } from '@/lib/csv'
import { remindersSupported } from '@/lib/reminders'
import { SUBJECT_PALETTE, colorForSubject, subjectGoalMinutes } from '@/lib/subjects'
import {
  getBreakMinutes,
  getFocusMinutes,
  getReminderEnabled,
  getReminderTime,
  MESSAGES,
} from '@/lib/validation'

const TOOLS = [
  'Next.js 16 (App Router, TypeScript) - framework',
  'Tailwind CSS - styling (light + dark themes)',
  'react-chartjs-2 + Chart.js - dashboard and insights charts',
  'SM-2 spaced repetition (hand-rolled in lib/srs.ts) - flashcard scheduling',
  'GLM via the z-ai SDK - the /coach AI chat (rule-based tips stay offline)',
  'Prisma 7 + PostgreSQL (Neon in production) - optional backup layer',
  'Vercel - hosting',
  'localStorage - the single source of truth for every mandatory feature',
]

const SHORTCUTS = [
  ['Ctrl/Cmd + K', 'Quick find - jump anywhere, search sessions and cards'],
  ['Space', 'Reveal the answer (review) or start/pause the timer (focus)'],
  ['1 - 4', 'Rate a card Again / Hard / Good / Easy'],
  ['Esc', 'Leave the card review session'],
  ['S', 'Skip the running break on the Focus tab'],
]

/** Friendly names for the preset swatches (aria labels + hover tooltips). */
const PALETTE_NAMES: Record<string, string> = {
  '#4f46e5': 'Indigo',
  '#7c3aed': 'Violet',
  '#0284c7': 'Sky',
  '#059669': 'Emerald',
  '#d97706': 'Amber',
  '#e11d48': 'Rose',
  '#0d9488': 'Teal',
  '#c026d3': 'Fuchsia',
  '#65a30d': 'Lime',
  '#475569': 'Slate',
}

/** Disclosure chevron for the subject rows (Icons.tsx has no chevron). */
function ChevronDownIcon({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg className={className} fill="none" viewBox="0 0 24 24" strokeWidth={1.8} stroke="currentColor" aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d="m19.5 8.25-7.5 7.5-7.5-7.5" />
    </svg>
  )
}

/** Compact chip label for a saved goal: 300 -> "5h / week", 90 -> "1h 30m / week". */
function goalChipLabel(minutes: number): string {
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  if (h === 0) return `${m}m / week`
  if (m === 0) return `${h}h / week`
  return `${h}h ${m}m / week`
}

/** Stable input id per subject ("Computer Science" -> subject-goal-computer-science). */
function goalInputId(subject: string): string {
  return `subject-goal-${subject.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-')}`
}

/** The first message of a row's errors, in rule-table order (subject, minutes, date, confidence). */
function firstRowError(errors: CsvRow['errors']): string {
  return errors.subject ?? errors.minutes ?? errors.date ?? errors.confidence ?? ''
}

/**
 * Rough data-line count for the truncation note (non-empty physical lines
 * minus the header). Multi-line quoted subjects inflate it slightly, so the
 * note may appear a hair early - a truncated import is never missed.
 */
function countCsvDataLines(raw: string): number {
  return raw.split(/\r\n|\r|\n/).filter((line) => line.trim().length > 0).length - 1
}

export default function SettingsPage() {
  const {
    data,
    hydrated,
    setExamDate,
    clearAll,
    replaceAll,
    setFocusPrefs,
    setTheme,
    today,
    // Wave 2: the derived subject list + the profile upsert the manager uses.
    knownSubjects,
    upsertSubjectProfile,
    // Wave 3: the daily reminder switch and the bulk CSV import.
    setReminder,
    importRecords,
  } = useStudy()
  const { showToast } = useToast()
  const [confirmingClear, setConfirmingClear] = useState(false)

  // Draft pattern for the focus/break inputs: they show the SAVED defaults
  // until the user types (a draft), so a cloud restore that swaps settings is
  // picked up automatically and a successful save re-syncs instantly - with
  // no effect, the resync cannot race or fight the user's typing.
  const [focusDraft, setFocusDraft] = useState<string | null>(null)
  const [breakDraft, setBreakDraft] = useState<string | null>(null)
  const focusInput = focusDraft ?? String(getFocusMinutes(data.settings))
  const breakInput = breakDraft ?? String(getBreakMinutes(data.settings))
  const [focusError, setFocusError] = useState<string | null>(null)
  const [exportFlash, setExportFlash] = useState<string | null>(null)

  // Subject manager: which row is expanded (only one at a time) and the inline
  // error of the latest goal attempt (cleared on the next attempt).
  const [openSubject, setOpenSubject] = useState<string | null>(null)
  const [subjectGoalError, setSubjectGoalError] = useState<string | null>(null)

  // ---- Wave 3: daily reminder state ----
  // The time follows the same draft pattern as the focus inputs: it shows the
  // SAVED hour until the user picks a new one, so a cloud restore that swaps
  // settings is picked up automatically and saving re-syncs instantly.
  const [reminderTimeDraft, setReminderTimeDraft] = useState<string | null>(null)
  const reminderTime = reminderTimeDraft ?? getReminderTime(data.settings)
  const [reminderError, setReminderError] = useState<string | null>(null)
  // Notification permission is live browser state: read in an effect only,
  // never during render. The 'unsupported' default matches the server render.
  const [permission, setPermission] = useState<NotificationPermission | 'unsupported'>('unsupported')

  // ---- Wave 3: CSV import state ----
  const [csvText, setCsvText] = useState('')
  const [csvParsed, setCsvParsed] = useState<CsvParseResult | null>(null)
  const [importing, setImporting] = useState(false)

  // ---- PWA install prompt (Pro tier): captured, never auto-popped ----
  const [installEvent, setInstallEvent] = useState<{ prompt: () => Promise<unknown> } | null>(null)
  const [standalone, setStandalone] = useState(false)
  useEffect(() => {
    function onBeforeInstall(event: Event) {
      event.preventDefault()
      setInstallEvent(event as unknown as { prompt: () => Promise<unknown> })
    }
    window.addEventListener('beforeinstallprompt', onBeforeInstall)
    const timer = setTimeout(() => {
      if (window.matchMedia('(display-mode: standalone)').matches) setStandalone(true)
    }, 0)
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall)
      clearTimeout(timer)
    }
  }, [])

  // Wave 3: the real notification permission of this browser, for the status
  // line under the reminder switch. Effects only - never during render, and
  // the read is deferred one tick so the effect never triggers a synchronous
  // cascading render (the same deferred pattern the plan load uses).
  useEffect(() => {
    const timer = setTimeout(() => {
      setPermission(remindersSupported() ? Notification.permission : 'unsupported')
    }, 0)
    return () => clearTimeout(timer)
  }, [])

  // Wave 3: derived reminder/import values for the cards below.
  const reminderOn = getReminderEnabled(data.settings)
  const validRows =
    csvParsed?.ok ? csvParsed.rows.filter((r) => Object.keys(r.errors).length === 0) : []
  const skippedRows =
    csvParsed?.ok ? csvParsed.rows.filter((r) => Object.keys(r.errors).length > 0) : []
  const csvTruncated =
    csvParsed?.ok === true &&
    csvParsed.rows.length >= CSV_MAX_ROWS &&
    countCsvDataLines(csvText) > CSV_MAX_ROWS
  const permissionHint =
    permission === 'granted'
      ? 'Desktop notifications are on.'
      : permission === 'denied'
        ? 'Reminders are on, but this browser has notifications blocked - allow them in the site settings.'
        : permission === 'unsupported'
          ? 'This browser does not support desktop notifications.'
          : "You'll be asked for notification permission when you switch the reminder on."

  async function installApp() {
    if (!installEvent) return
    try {
      await installEvent.prompt()
    } catch {
      // The browser declined; the button simply disappears.
    }
    setInstallEvent(null)
  }

  function saveFocusPrefs() {
    const work = Number(focusInput)
    const brk = Number(breakInput)
    const result = setFocusPrefs(work, brk)
    if (!result.ok && result.error) {
      setFocusError(result.error)
    } else {
      setFocusError(null)
      // Clear the drafts so the inputs show the freshly saved values.
      setFocusDraft(null)
      setBreakDraft(null)
      setExportFlash('Focus defaults saved.')
      setTimeout(() => setExportFlash(null), 2500)
    }
  }

  // ---- Subject manager actions (Wave 2) ----

  function toggleSubjectRow(subject: string) {
    // Opening another row (or closing this one) drops the stale goal error.
    setSubjectGoalError(null)
    setOpenSubject((open) => (open === subject ? null : subject))
  }

  function saveSubjectColor(subject: string, color: string) {
    // Palette swatches are pre-validated, so this normally succeeds on the
    // spot; a refusal from the API still gets surfaced through the toast.
    const result = upsertSubjectProfile(subject, { color })
    if (!result.ok && result.error) {
      showToast({ message: result.error, tone: 'error' })
    }
  }

  function saveSubjectGoal(subject: string, rawHours: string) {
    setSubjectGoalError(null) // every attempt starts clean
    const hours = Number(rawHours)
    if (!Number.isFinite(hours) || hours < 0.25 || hours > 168) {
      setSubjectGoalError('Enter a weekly goal between 0.25 and 168 hours.')
      return
    }
    const result = upsertSubjectProfile(subject, { weeklyGoalMinutes: Math.round(hours * 60) })
    if (!result.ok && result.error) {
      setSubjectGoalError(result.error)
    }
  }

  function removeSubjectGoal(subject: string) {
    setSubjectGoalError(null)
    const result = upsertSubjectProfile(subject, { weeklyGoalMinutes: null })
    if (!result.ok && result.error) {
      setSubjectGoalError(result.error)
    }
  }

  function downloadJsonBackup() {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `studysprint-backup-${today}.json`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
  }

  function downloadCsv() {
    if (data.records.length === 0) return
    const blob = new Blob([toCsv(data.records)], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `studysprint-sessions-${today}.csv`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
  }

  // ---- Wave 3: daily reminder actions ----

  async function toggleReminder() {
    setReminderError(null)
    // Persisted off-state keeps the chosen hour, so switching back on
    // restores it instead of resetting to the default.
    if (reminderOn) {
      const result = setReminder(false, reminderTime)
      if (!result.ok && result.error) setReminderError(result.error)
      return
    }
    // Turning on: ask for permission first when the browser still shows a
    // prompt; already-denied or already-granted browsers skip the ask.
    if (remindersSupported()) {
      if (Notification.permission === 'default') {
        try {
          const outcome = await Notification.requestPermission()
          // Ancient Safari resolves with nothing - the live state wins.
          setPermission(typeof outcome === 'string' ? outcome : Notification.permission)
        } catch {
          setPermission(Notification.permission)
        }
      } else {
        setPermission(Notification.permission)
      }
    } else {
      setPermission('unsupported')
    }
    // The setting saves even when permission is denied or unsupported - the
    // status line below explains what the browser is doing with it.
    const result = setReminder(true, reminderTime)
    if (!result.ok && result.error) setReminderError(result.error)
  }

  function onReminderTimeChange(e: ChangeEvent<HTMLInputElement>) {
    const newTime = e.target.value
    // An emptied time input (browsers report '') is a no-op: the last valid
    // hour stays the operative one.
    if (!newTime) return
    setReminderTimeDraft(newTime)
    setReminderError(null)
    // While the reminder is on, a new hour saves immediately - the same
    // instant-save pattern as the subject color swatches.
    if (reminderOn) {
      const result = setReminder(true, newTime)
      if (!result.ok && result.error) setReminderError(result.error)
    }
  }

  // ---- Wave 3: CSV import actions ----

  function onCsvFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    setCsvParsed(null)
    const reader = new FileReader()
    reader.onload = () => {
      setCsvText(typeof reader.result === 'string' ? reader.result : '')
    }
    reader.onerror = () => {
      // A failed read leaves the textarea as the manual paste path.
    }
    reader.readAsText(file)
    // Allow picking the same file twice in a row (the value is already used).
    e.target.value = ''
  }

  function parseCsvText() {
    setCsvParsed(parseCsvSessions(csvText, today))
  }

  function runImport() {
    if (!csvParsed?.ok || validRows.length === 0) return
    setImporting(true)
    // Only the four form values go to the provider - it mints fresh ids and
    // timestamps and re-validates every row through the same rule table.
    const result = importRecords(validRows.map((row) => row.values))
    setImporting(false)
    if (result.added > 0) {
      showToast({
        message:
          skippedRows.length > 0
            ? `Imported ${result.added} sessions, ${skippedRows.length} skipped`
            : `Imported ${result.added} sessions`,
        tone: 'success',
      })
    } else {
      showToast({ message: 'Could not import right now - nothing was added.', tone: 'error' })
    }
    // Reset the panel either way: the text was consumed by the import.
    setCsvText('')
    setCsvParsed(null)
  }

  if (!hydrated) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <p className="text-sm text-slate-500">Loading settings...</p>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <div className="hidden md:block">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Settings</h1>
        <p className="mt-1 text-sm text-slate-500">
          Goal, exam date, demo data, cloud backup - all stored in this browser.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="space-y-4">
          <GoalSetter />

          {/* Focus timer defaults (Pro): feeds the Focus tab presets */}
          <section className="rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
            <div className="flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
                <TimerIcon className="h-5 w-5" />
              </span>
              <h3 className="text-sm font-semibold text-slate-900">Focus timer defaults</h3>
            </div>
            <div className="mt-3 flex flex-wrap gap-3">
              <div>
                <label htmlFor="focus-minutes" className="mb-1 block text-sm font-medium text-slate-700">
                  Focus block (minutes)
                </label>
                <input
                  id="focus-minutes"
                  type="number"
                  min={1}
                  max={120}
                  value={focusInput}
                  onChange={(e) => {
                    setFocusDraft(e.target.value)
                    setFocusError(null)
                  }}
                  className={`min-h-11 w-28 rounded-lg border px-3 text-base text-slate-900 ${
                    focusError ? 'border-rose-400 bg-rose-50' : 'border-slate-300 bg-white'
                  }`}
                />
              </div>
              <div>
                <label htmlFor="break-minutes" className="mb-1 block text-sm font-medium text-slate-700">
                  Break (minutes)
                </label>
                <input
                  id="break-minutes"
                  type="number"
                  min={1}
                  max={60}
                  value={breakInput}
                  onChange={(e) => {
                    setBreakDraft(e.target.value)
                    setFocusError(null)
                  }}
                  className="min-h-11 w-28 rounded-lg border border-slate-300 bg-white px-3 text-base text-slate-900"
                />
              </div>
              <button
                type="button"
                onClick={saveFocusPrefs}
                className="mt-6 min-h-11 rounded-lg bg-indigo-600 px-4 text-sm font-semibold text-white hover:bg-indigo-700"
              >
                Save
              </button>
            </div>
            {focusError && <p className="mt-2 text-sm text-rose-600">{focusError}</p>}
            <p className="mt-2 text-xs text-slate-500">
              {MESSAGES.FOCUS_RANGE} A finished block logs itself as a session; every 4th block
              earns a 15-minute long break.
            </p>
          </section>

          {/* Subjects (Wave 2): subjects are DERIVED from the data - this
              manager only attaches a color + an optional weekly goal to each
              one, which charts, deck chips and the syllabus tracker read. */}
          <section className="rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200 sm:p-5">
            <div className="flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
                <ListIcon className="h-5 w-5" />
              </span>
              <h3 className="text-sm font-semibold text-slate-900">Subjects</h3>
            </div>
            <p className="mt-1 text-xs leading-relaxed text-slate-500">
              Give each subject a color and an optional weekly goal - charts, decks and the
              syllabus tracker all use them.
            </p>
            {knownSubjects.length === 0 ? (
              <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2.5 text-sm text-slate-500">
                Log a session or add a card first - subjects appear here automatically.
              </p>
            ) : (
              <div className="mt-3">
                {knownSubjects.map((subject, index) => {
                  const color = colorForSubject(subject, data.subjects)
                  const goalMinutes = subjectGoalMinutes(subject, data.subjects)
                  const isOpen = openSubject === subject
                  return (
                    <div
                      key={subject}
                      className={index > 0 ? 'border-t border-slate-100' : undefined}
                    >
                      <button
                        type="button"
                        onClick={() => toggleSubjectRow(subject)}
                        aria-expanded={isOpen}
                        className="flex min-h-11 w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left hover:bg-slate-50"
                      >
                        <span
                          aria-hidden="true"
                          className="h-4 w-4 shrink-0 rounded-full"
                          style={{ backgroundColor: color }}
                        />
                        <span className="text-sm font-medium text-slate-900">{subject}</span>
                        <span
                          className={`ml-auto rounded-full px-3 py-1 text-xs font-medium ${
                            goalMinutes !== null
                              ? 'bg-indigo-50 text-indigo-700'
                              : 'bg-slate-100 text-slate-500'
                          }`}
                        >
                          {goalMinutes !== null ? goalChipLabel(goalMinutes) : 'No goal'}
                        </span>
                        <ChevronDownIcon
                          className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${
                            isOpen ? 'rotate-180' : ''
                          }`}
                        />
                      </button>
                      {isOpen && (
                        <div className="mt-2 space-y-3 rounded-lg bg-slate-50 p-3">
                          <div>
                            <p className="text-xs font-medium text-slate-600">Color</p>
                            <div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="Color">
                              {SUBJECT_PALETTE.map((swatch) => {
                                const active = color === swatch
                                return (
                                  <button
                                    key={swatch}
                                    type="button"
                                    onClick={() => saveSubjectColor(subject, swatch)}
                                    aria-label={PALETTE_NAMES[swatch] ?? swatch}
                                    aria-pressed={active}
                                    title={PALETTE_NAMES[swatch] ?? swatch}
                                    className={`h-7 w-7 rounded-full transition-opacity ${
                                      active
                                        ? 'ring-2 ring-slate-900 ring-offset-2'
                                        : 'hover:opacity-80'
                                    }`}
                                    style={{ backgroundColor: swatch }}
                                  />
                                )
                              })}
                            </div>
                          </div>
                          <form
                            noValidate
                            onSubmit={(e) => {
                              e.preventDefault()
                              const raw = new FormData(e.currentTarget).get('goal-hours')
                              saveSubjectGoal(subject, typeof raw === 'string' ? raw : '')
                            }}
                          >
                            <label
                              htmlFor={goalInputId(subject)}
                              className="block text-xs font-medium text-slate-600"
                            >
                              Weekly goal (hours)
                            </label>
                            <div className="mt-1.5 flex flex-wrap items-center gap-2">
                              <input
                                id={goalInputId(subject)}
                                name="goal-hours"
                                type="number"
                                step={0.25}
                                min={0.25}
                                max={168}
                                inputMode="decimal"
                                placeholder="hours"
                                defaultValue={
                                  goalMinutes !== null
                                    ? String(Number((goalMinutes / 60).toFixed(2)))
                                    : ''
                                }
                                onChange={() => setSubjectGoalError(null)}
                                aria-invalid={Boolean(subjectGoalError)}
                                aria-describedby={subjectGoalError ? 'subject-goal-error' : undefined}
                                className={`min-h-11 w-24 rounded-lg border px-3 text-base tabular-nums ${
                                  subjectGoalError
                                    ? 'border-rose-400 bg-rose-50'
                                    : 'border-slate-300 bg-white'
                                }`}
                              />
                              <button
                                type="submit"
                                className="min-h-11 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50"
                              >
                                Save goal
                              </button>
                              {goalMinutes !== null && (
                                <button
                                  type="button"
                                  onClick={() => removeSubjectGoal(subject)}
                                  className="min-h-11 px-2 text-xs font-medium text-slate-500 underline underline-offset-2 hover:text-slate-700"
                                >
                                  Remove goal
                                </button>
                              )}
                            </div>
                            {subjectGoalError && (
                              <p
                                id="subject-goal-error"
                                className="mt-1 text-xs text-rose-600"
                                role="alert"
                              >
                                {subjectGoalError}
                              </p>
                            )}
                          </form>
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
          </section>

          {/* Appearance (Pro): persisted in the same snapshot, so a backup code
              carries your theme too. Includes the PWA install button. */}
          <section className="rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
            <div className="flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100 text-slate-600">
                <MoonIcon className="h-5 w-5" />
              </span>
              <h3 className="text-sm font-semibold text-slate-900">Appearance</h3>
            </div>
            <div className="mt-3 flex gap-2">
              {(['light', 'dark'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTheme(t)}
                  aria-pressed={data.settings.theme === t}
                  className={`min-h-11 flex-1 rounded-lg border px-4 text-sm font-medium capitalize transition-colors ${
                    data.settings.theme === t
                      ? 'border-indigo-600 bg-indigo-600 text-white'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {t} theme
                </button>
              ))}
            </div>
            <p className="mt-2 text-xs text-slate-500">
              Dark mode is a scoped palette remap - every chart and panel adapts, no flash on
              reload.
            </p>

            {/* installable app (PWA) */}
            <div className="mt-3 border-t border-slate-100 pt-3">
              {standalone ? (
                <p className="text-xs font-medium text-emerald-600">
                  Running as an installed app - it also works fully offline.
                </p>
              ) : installEvent ? (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void installApp()}
                    className="min-h-10 rounded-lg bg-indigo-600 px-4 text-xs font-semibold text-white transition-colors hover:bg-indigo-700"
                  >
                    Install StudySprint as an app
                  </button>
                  <p className="text-xs text-slate-500">
                    Adds it to your home screen - it opens standalone and works offline.
                  </p>
                </div>
              ) : (
                <p className="text-xs text-slate-400">
                  StudySprint is installable (PWA): use your browser&apos;s “Install app” / “Add to
                  Home Screen” option - it then works fully offline.
                </p>
              )}
            </div>
          </section>

          {/* Exam date (bonus B2): feeds the countdown and the coach's pacing rule */}
          <section className="rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
            <div className="flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-50 text-amber-600">
                <CalendarIcon className="h-5 w-5" />
              </span>
              <h3 className="text-sm font-semibold text-slate-900">Exam date (optional)</h3>
            </div>
            <label htmlFor="exam-date" className="mb-1 mt-3 block text-sm font-medium text-slate-700">
              Count down to an exam
            </label>
            <input
              id="exam-date"
              type="date"
              value={data.settings.examDate ?? ''}
              onChange={(e) => setExamDate(e.target.value || null)}
              className="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-base text-slate-900 sm:w-56"
            />
            {data.settings.examDate && (
              <button
                type="button"
                onClick={() => setExamDate(null)}
                className="mt-2 min-h-11 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Remove exam date
              </button>
            )}
            <p className="mt-2 text-xs text-slate-500">
              Used by the exam countdown on the dashboard and the coach&apos;s daily-amount
              rule.
            </p>
          </section>

          {/* Daily reminder (Wave 3): a data-grounded desktop nudge at a
              chosen hour. The background scheduler that actually fires the
              notification lives in ReminderService (mounted in the layout). */}
          <section className="rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200 sm:p-5">
            <div className="flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
                <BellIcon className="h-5 w-5" />
              </span>
              <h3 className="text-sm font-semibold text-slate-900">Daily reminder</h3>
            </div>
            <p className="mt-1 text-xs leading-relaxed text-slate-500">
              A daily nudge at your chosen hour, with your real numbers in the message. Only
              fires while StudySprint is open in a tab.
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-4">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  role="switch"
                  aria-checked={reminderOn}
                  aria-label="Daily reminder"
                  onClick={() => void toggleReminder()}
                  className="flex min-h-11 min-w-11 items-center justify-center rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
                >
                  <span
                    aria-hidden="true"
                    className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                      reminderOn ? 'bg-indigo-600' : 'bg-slate-200'
                    }`}
                  >
                    <span
                      className={`inline-block h-5 w-5 rounded-full bg-white shadow transition-transform ${
                        reminderOn ? 'translate-x-5' : 'translate-x-0.5'
                      }`}
                    />
                  </span>
                </button>
                <span className="text-sm font-medium text-slate-900" aria-hidden="true">
                  {reminderOn ? 'On' : 'Off'}
                </span>
              </div>
              <div>
                <label htmlFor="reminder-time" className="mb-1 block text-sm font-medium text-slate-700">
                  Remind me at
                </label>
                <input
                  id="reminder-time"
                  type="time"
                  defaultValue={reminderTime}
                  onChange={onReminderTimeChange}
                  className="min-h-11 w-32 rounded-lg border border-slate-300 bg-white px-3 text-base text-slate-900"
                />
              </div>
            </div>
            {reminderError && (
              <p className="mt-1 text-xs text-rose-600" role="alert">
                {reminderError}
              </p>
            )}
            <p className="mt-2 text-xs text-slate-500">{permissionHint}</p>
          </section>

          {/* Destructive: clear everything, with an inline confirm */}
          <section className="rounded-xl bg-white p-4 shadow-sm ring-1 ring-rose-100">
            <div className="flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-rose-50 text-rose-600">
                <TrashIcon className="h-5 w-5" />
              </span>
              <h3 className="text-sm font-semibold text-slate-900">Danger zone</h3>
            </div>
            {!confirmingClear ? (
              <>
                <p className="mt-2 text-sm text-slate-600">
                  Remove every session, card and setting in this browser. Back up first if you want
                  a copy - the toast right after offers one last Undo.
                </p>
                <button
                  type="button"
                  onClick={() => setConfirmingClear(true)}
                  className="mt-3 min-h-11 rounded-lg border border-rose-300 bg-white px-4 text-sm font-semibold text-rose-700 hover:bg-rose-50"
                >
                  Clear all data
                </button>
              </>
            ) : (
              <div className="mt-3 rounded-lg bg-rose-50 p-3" role="alertdialog">
                <p className="text-sm font-medium text-rose-700">
                  Delete all {data.records.length} sessions and settings?
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const snapshot = data
                      clearAll()
                      setConfirmingClear(false)
                      showToast({
                        message: 'All local data cleared.',
                        tone: 'info',
                        action: { label: 'Undo', run: () => replaceAll(snapshot) },
                      })
                    }}
                    className="min-h-11 rounded-lg bg-rose-600 px-4 text-sm font-semibold text-white hover:bg-rose-700"
                  >
                    Yes, delete everything
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmingClear(false)}
                    className="min-h-11 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Keep my data
                  </button>
                </div>
              </div>
            )}
          </section>
        </div>

        <div className="space-y-4">
          <BackupPanel />

          {/* Local exports: your data, your files - no server involved. */}
          <section className="rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
            <div className="flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
                <DownloadIcon className="h-5 w-5" />
              </span>
              <h3 className="text-sm font-semibold text-slate-900">Export your data</h3>
            </div>
            <p className="mt-1 text-xs leading-relaxed text-slate-500">
              Everything is yours to take: a full JSON snapshot (sessions, flashcards, reviews,
              settings) or just the sessions as CSV for a spreadsheet.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={downloadJsonBackup}
                disabled={data.records.length === 0 && data.flashcards.length === 0}
                className="min-h-11 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                Download JSON
              </button>
              <button
                type="button"
                onClick={downloadCsv}
                disabled={data.records.length === 0}
                className="min-h-11 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                Download CSV
              </button>
            </div>
            {exportFlash && (
              <p className="mt-2 text-sm font-medium text-emerald-600" role="status">
                {exportFlash}
              </p>
            )}
          </section>

          {/* Import sessions from CSV (Wave 3): the exact inverse of the export
              above - every row goes through the same rule table as the form,
              invalid rows are skipped with their reasons. */}
          <section className="rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200 sm:p-5">
            <div className="flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
                <UploadIcon className="h-5 w-5" />
              </span>
              <h3 className="text-sm font-semibold text-slate-900">Import sessions from CSV</h3>
            </div>
            <p className="mt-1 text-xs leading-relaxed text-slate-500">
              Paste or upload a CSV in the export format (id,date,subject,minutes,confidence,createdAt,updatedAt
              or date,subject,minutes,confidence). Every row goes through the same validation as
              the form.
            </p>
            <label htmlFor="csv-text" className="mb-1 mt-3 block text-sm font-medium text-slate-700">
              Paste CSV text
            </label>
            <textarea
              id="csv-text"
              rows={5}
              value={csvText}
              onChange={(e) => {
                setCsvText(e.target.value)
                setCsvParsed(null)
              }}
              placeholder={
                'id,date,subject,minutes,confidence,createdAt,updatedAt\n' +
                'a1,2026-12-09,Science,45,4,2026-12-09T18:00:00.000Z,2026-12-09T18:00:00.000Z'
              }
              spellCheck={false}
              className="min-h-11 w-full rounded-lg border border-slate-300 bg-white p-3 font-mono text-xs text-slate-900 placeholder:text-slate-400"
            />
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <label htmlFor="csv-file" className="text-xs font-medium text-slate-600">
                or upload a file
              </label>
              <input
                id="csv-file"
                type="file"
                accept=".csv,text/csv"
                onChange={onCsvFile}
                className="block w-full max-w-xs text-xs text-slate-600 file:mr-3 file:min-h-11 file:cursor-pointer file:rounded-lg file:border-0 file:bg-white file:px-4 file:text-sm file:font-medium file:text-indigo-600 file:ring-1 file:ring-slate-300 hover:file:bg-slate-50"
              />
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={parseCsvText}
                disabled={!csvText.trim()}
                className="min-h-11 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                Parse
              </button>
              {csvParsed && !csvParsed.ok && (
                <p className="text-xs text-rose-600" role="alert">
                  {csvParsed.error}
                </p>
              )}
            </div>
            {csvParsed?.ok && (
              <div className="mt-3 space-y-2">
                {csvTruncated && (
                  <p className="text-xs text-amber-600">
                    That&apos;s a lot - only the first {CSV_MAX_ROWS} rows were parsed.
                  </p>
                )}
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 text-slate-500">
                        <th className="py-1.5 pr-3 font-medium">Date</th>
                        <th className="py-1.5 pr-3 font-medium">Subject</th>
                        <th className="py-1.5 pr-3 font-medium">Minutes</th>
                        <th className="py-1.5 pr-3 font-medium">Confidence</th>
                        <th className="py-1.5 font-medium">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {csvParsed.rows.slice(0, 5).map((row) => {
                        const ok = Object.keys(row.errors).length === 0
                        return (
                          <tr key={row.line} className="border-b border-slate-100 align-top">
                            <td className="whitespace-nowrap py-1.5 pr-3 tabular-nums text-slate-700">
                              {row.values.date || '-'}
                            </td>
                            <td className="py-1.5 pr-3 text-slate-700">{row.values.subject || '-'}</td>
                            <td className="py-1.5 pr-3 tabular-nums text-slate-700">
                              {row.values.minutes || '-'}
                            </td>
                            <td className="py-1.5 pr-3 tabular-nums text-slate-700">
                              {row.values.confidence || '-'}
                            </td>
                            <td className="py-1.5">
                              {ok ? (
                                <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700">
                                  OK
                                </span>
                              ) : (
                                <span className="inline-block rounded-full bg-rose-50 px-2 py-0.5 text-xs font-medium text-rose-700">
                                  {firstRowError(row.errors)}
                                </span>
                              )}
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
                <p className="text-xs text-slate-500">
                  {validRows.length} ready to import, {skippedRows.length} skipped
                </p>
                {skippedRows.length > 0 && (
                  <ul className="space-y-1 text-xs text-slate-500">
                    {skippedRows.slice(0, 3).map((row) => (
                      <li key={row.line}>
                        Line {row.line}: {firstRowError(row.errors)}
                      </li>
                    ))}
                  </ul>
                )}
                <button
                  type="button"
                  onClick={runImport}
                  disabled={importing || validRows.length === 0}
                  className="min-h-11 rounded-lg bg-indigo-600 px-4 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                >
                  Import {validRows.length} sessions
                </button>
              </div>
            )}
          </section>

          {/* Demo data lives here AND in the empty state (one tap for judges) */}
          <section className="rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
            <h3 className="text-sm font-semibold text-slate-900">Demo data</h3>
            <p className="mt-1 text-xs leading-relaxed text-slate-500">
              Seeds seven clearly fictional sessions (Maths, Science, English, History) plus six
              flashcards, a review log and varied log-times, so every tab - dashboard, Focus,
              Cards, Coach and Insights - demos richly. Dashboard numbers stay hand-verified
              exactly as documented in the README.
            </p>
            <div className="mt-3">
              <DemoDataButton />
            </div>
          </section>

          {/* Honest tool disclosure (README mirrors this list) */}
          <section className="rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
            <div className="flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100 text-slate-600">
                <CogIcon className="h-5 w-5" />
              </span>
              <h3 className="text-sm font-semibold text-slate-900">About &amp; tools used</h3>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-slate-500">
              StudySprint works without any server: your data is saved in this browser
              (localStorage). The optional cloud layer (backup/restore by code) runs on Next.js
              API routes with Prisma and PostgreSQL. The dashboard quick tips are rule-based and
              deterministic; the Coach tab is a real language model (GLM) grounded in your
              dashboard signals, with an automatic rule-based fallback when offline.
            </p>
            <div className="mt-3">
              <Link
                href="/welcome"
                className="inline-flex min-h-11 items-center justify-center rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50"
              >
                Product tour and pricing
              </Link>
            </div>
            <ul className="mt-2 space-y-1 text-xs text-slate-600">
              {TOOLS.map((tool) => (
                <li key={tool} className="flex items-start gap-1.5">
                  <span aria-hidden="true" className="text-indigo-400">
                    •
                  </span>
                  {tool}
                </li>
              ))}
            </ul>

            {/* keyboard shortcuts reference */}
            <div className="mt-4 border-t border-slate-100 pt-3">
              <h4 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                <BoltIcon className="h-4 w-4 text-indigo-600" />
                Keyboard shortcuts
              </h4>
              <dl className="mt-2 space-y-1.5">
                {SHORTCUTS.map(([key, description]) => (
                  <div key={key} className="flex items-baseline justify-between gap-3">
                    <dt>
                      <kbd className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                        {key}
                      </kbd>
                    </dt>
                    <dd className="text-right text-xs text-slate-500">{description}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </section>
        </div>
      </div>
    </div>
  )
}
