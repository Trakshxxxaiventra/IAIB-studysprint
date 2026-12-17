// The recalculate engine (blueprint Section 4.3 / 7). One pure function reads
// ALL records after every mutation and recomputes every derived metric:
// rolling-week total, per-subject minutes, weakest subject, progress, alerts,
// streak and exam countdown. Nothing derived is ever stored or cached across
// mutations - this is what makes "must update immediately" impossible to break.
//
// The dashboard ALWAYS computes from all records, never from a filtered subset.

import { addDays, diffDays, isInRollingWeek } from './week.ts'
import { formatMinutes } from './format.ts'
import type { SessionRecord, Settings } from './types.ts'

export interface SubjectStat {
  /** Canonical display name (the most recent casing used by the student). */
  subject: string
  /** Total minutes in the rolling window. */
  minutes: number
  /** Lowest confidence recorded in the window. */
  lowestConfidence: number
  /** Average confidence in the window (for the chart tooltip). */
  averageConfidence: number
}

export interface NeglectInfo {
  subject: string
  days: number
}

export interface AlertItem {
  id: string
  kind: 'neglect' | 'gap' | 'success'
  text: string
}

export interface DashboardData {
  today: string
  windowStart: string
  weekTotalMinutes: number
  /** Per-subject minutes across the rolling window, sorted by minutes desc. */
  perSubject: SubjectStat[]
  /** Weakest subject in the window (lowest confidence; ties: fewer minutes, then A-Z). */
  weakestSubject: { subject: string; confidence: number } | null
  goalHours: number
  goalMinutes: number
  goalReached: boolean
  /** 0-100, visually capped; never used to claim more than 100%. */
  progressPercent: number
  remainingMinutes: number
  alerts: AlertItem[]
  /** Subjects not studied for 3+ days (fed to the coach and the alert area). */
  neglectList: NeglectInfo[]
  /** Consecutive days with at least one session, ending today (or yesterday). */
  streakDays: number
  /** Days until the exam date, or null when unset/past. */
  daysToExam: number | null
  /** All records sorted newest first (session date desc, then createdAt desc). */
  sortedRecords: SessionRecord[]
}

/** Sort newest first: by session date desc, then createdAt desc within a date. */
export function sortNewestFirst(records: SessionRecord[]): SessionRecord[] {
  return [...records].sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? 1 : -1
    if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? 1 : -1
    return a.id < b.id ? 1 : -1
  })
}

/**
 * Compute the whole dashboard in one pass. `today` is injected so tests can
 * pin the date; the app passes the live local date string.
 */
export function computeDashboard(
  records: SessionRecord[],
  settings: Settings,
  today: string
): DashboardData {
  const windowStart = addDays(today, -6)
  const sortedRecords = sortNewestFirst(records)

  // ---- rolling window ----
  const weekRecords = records.filter((r) => isInRollingWeek(r.date, today))
  const weekTotalMinutes = weekRecords.reduce((sum, r) => sum + r.minutes, 0)

  // ---- per-subject stats (window only) ----
  // Grouped case-insensitively; the display name is the most recent casing.
  const byKey = new Map<
    string,
    { display: string; minutes: number; confidences: number[]; lastDate: string }
  >()
  for (const r of weekRecords) {
    const key = r.subject.trim().toLowerCase()
    const entry = byKey.get(key)
    if (entry) {
      entry.minutes += r.minutes
      entry.confidences.push(r.confidence)
      if (r.date >= entry.lastDate) entry.display = r.subject.trim()
      entry.lastDate = entry.lastDate > r.date ? entry.lastDate : r.date
    } else {
      byKey.set(key, {
        display: r.subject.trim(),
        minutes: r.minutes,
        confidences: [r.confidence],
        lastDate: r.date,
      })
    }
  }
  const perSubject: SubjectStat[] = [...byKey.values()]
    .map((e) => ({
      subject: e.display,
      minutes: e.minutes,
      lowestConfidence: Math.min(...e.confidences),
      averageConfidence:
        Math.round((e.confidences.reduce((s, c) => s + c, 0) / e.confidences.length) * 10) / 10,
    }))
    .sort((a, b) => b.minutes - a.minutes || (a.subject < b.subject ? -1 : 1))

  // ---- weakest subject: lowest confidence in the window ----
  // Hours measure effort, confidence measures felt mastery. Ties are broken
  // by fewer total minutes in the window, then alphabetically.
  let weakestSubject: DashboardData['weakestSubject'] = null
  if (perSubject.length > 0) {
    const weakest = [...perSubject].sort(
      (a, b) =>
        a.lowestConfidence - b.lowestConfidence ||
        a.minutes - b.minutes ||
        (a.subject < b.subject ? -1 : 1)
    )[0]
    weakestSubject = { subject: weakest.subject, confidence: weakest.lowestConfidence }
  }

  // ---- goal + progress ----
  const goalHours = settings.weeklyGoalHours
  const goalMinutes = goalHours * 60
  const goalReached = weekTotalMinutes >= goalMinutes
  const remainingMinutes = Math.max(0, goalMinutes - weekTotalMinutes)
  const progressPercent = Math.min(
    100,
    goalMinutes > 0 ? Math.round((weekTotalMinutes / goalMinutes) * 100) : 0
  )

  // ---- alerts ----
  // Neglect: scan EVERY subject that has at least one record ever (not just the
  // window); days since that subject's most recent session. 3+ days = alert.
  const neglectList: NeglectInfo[] = []
  const lastBySubject = new Map<string, { display: string; lastDate: string }>()
  for (const r of sortedRecords) {
    const key = r.subject.trim().toLowerCase()
    const entry = lastBySubject.get(key)
    if (!entry) {
      lastBySubject.set(key, { display: r.subject.trim(), lastDate: r.date })
    } else if (r.date > entry.lastDate) {
      entry.lastDate = r.date
      entry.display = r.subject.trim()
    }
  }
  for (const [, info] of lastBySubject) {
    const days = diffDays(info.lastDate, today)
    if (days >= 3) neglectList.push({ subject: info.display, days })
  }
  neglectList.sort((a, b) => b.days - a.days || (a.subject < b.subject ? -1 : 1))

  const alerts: AlertItem[] = neglectList.map((n) => ({
    id: `neglect:${n.subject.toLowerCase()}`,
    kind: 'neglect' as const,
    text: `You haven't studied ${n.subject} for ${n.days} days. Time to revise it!`,
  }))
  if (!goalReached) {
    alerts.push({
      id: 'gap',
      kind: 'gap',
      text: `You're ${gapText(remainingMinutes)} short of this week's target.`,
    })
  } else {
    alerts.push({
      id: 'success',
      kind: 'success',
      text: 'Weekly target reached - great work!',
    })
  }

  // ---- streak: consecutive study days ending today (or yesterday) ----
  const daysWithStudy = new Set(records.map((r) => r.date))
  let streakDays = 0
  let cursor = daysWithStudy.has(today) ? today : addDays(today, -1)
  if (daysWithStudy.has(cursor)) {
    while (daysWithStudy.has(cursor)) {
      streakDays += 1
      cursor = addDays(cursor, -1)
    }
  }

  // ---- exam countdown ----
  let daysToExam: number | null = null
  if (settings.examDate) {
    const d = diffDays(today, settings.examDate)
    daysToExam = d >= 0 ? d : null
  }

  return {
    today,
    windowStart,
    weekTotalMinutes,
    perSubject,
    weakestSubject,
    goalHours,
    goalMinutes,
    goalReached,
    progressPercent,
    remainingMinutes,
    alerts,
    neglectList,
    streakDays,
    daysToExam,
    sortedRecords,
  }
}

/**
 * The gap alert amount, e.g. "7 hours" (blueprint: 10 h goal, 3 h logged shows
 * exactly "You're 7 hours short of this week's target."). Formatting follows
 * Section 7.3: whole numbers read "7 hours" ("1 hour"), fractions "6h 45m".
 */
function gapText(remainingMinutes: number): string {
  return formatMinutes(remainingMinutes)
}
