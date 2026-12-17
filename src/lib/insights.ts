// Insights (Pro tier): the analytics the dashboard's rolling week cannot show -
// long-range patterns. Every function is pure and recomputed from ALL records
// (and the review log), the same no-cached-derived-values philosophy as the
// engine. Nothing here is stored.

import { addDays, parseDateStr } from './week.ts'
import type { CardReview, Flashcard, SessionRecord } from './types.ts'

// ---- study heatmap (GitHub-style) ----

export interface HeatmapDay {
  /** Local 'YYYY-MM-DD'. */
  date: string
  /** Total minutes studied that day. */
  minutes: number
  /** 0 (Monday) .. 6 (Sunday) - the grid row. */
  weekday: number
  /** 0-based column: how many weeks back (0 = current week). */
  weekIndex: number
  /** Intensity bucket 0-4 for the color scale. */
  level: 0 | 1 | 2 | 3 | 4
}

/** Map minutes to a 5-step intensity bucket. */
export function heatLevel(minutes: number): 0 | 1 | 2 | 3 | 4 {
  if (minutes <= 0) return 0
  if (minutes < 30) return 1
  if (minutes < 60) return 2
  if (minutes < 120) return 3
  return 4
}

/**
 * Build the heatmap grid for the last `weeks` weeks (default 15), ending on
 * today's week. Columns are weeks (oldest first), rows are Monday..Sunday, so
 * the layout matches the CSS grid that renders it.
 */
export function buildHeatmap(records: SessionRecord[], today: string, weeks = 15): HeatmapDay[] {
  const minutesByDate = new Map<string, number>()
  for (const r of records) {
    minutesByDate.set(r.date, (minutesByDate.get(r.date) ?? 0) + r.minutes)
  }

  // Anchor the grid to the Monday of the current week.
  const todayDow = (parseDateStr(today).getDay() + 6) % 7 // 0 = Monday
  const monday = addDays(today, -todayDow)
  const gridStart = addDays(monday, -7 * (weeks - 1))

  const out: HeatmapDay[] = []
  for (let w = 0; w < weeks; w++) {
    for (let d = 0; d < 7; d++) {
      const date = addDays(gridStart, w * 7 + d)
      const minutes = minutesByDate.get(date) ?? 0
      out.push({
        date,
        minutes,
        weekday: d,
        weekIndex: w,
        level: heatLevel(minutes),
      })
    }
  }
  return out
}

/** Month labels for the heatmap header: first week of each month that appears. */
export function heatmapMonthLabels(days: HeatmapDay[]): { weekIndex: number; label: string }[] {
  const seen = new Set<string>()
  const labels: { weekIndex: number; label: string }[] = []
  for (const day of days) {
    if (day.date.slice(8) !== '01') continue
    const month = day.date.slice(0, 7)
    if (seen.has(month)) continue
    seen.add(month)
    const label = parseDateStr(day.date).toLocaleDateString('en-US', { month: 'short' })
    labels.push({ weekIndex: day.weekIndex, label })
  }
  return labels
}

// ---- daily trend ----

export interface DaySeriesPoint {
  date: string
  minutes: number
}

/** Minutes per day for the last `days` days (inclusive of today), oldest first. */
export function buildDailyMinutes(records: SessionRecord[], today: string, days = 30): DaySeriesPoint[] {
  const minutesByDate = new Map<string, number>()
  for (const r of records) {
    minutesByDate.set(r.date, (minutesByDate.get(r.date) ?? 0) + r.minutes)
  }
  const out: DaySeriesPoint[] = []
  for (let i = days - 1; i >= 0; i--) {
    const date = addDays(today, -i)
    out.push({ date, minutes: minutesByDate.get(date) ?? 0 })
  }
  return out
}

// ---- hour of day ----

/**
 * How many sessions were logged in each hour 0-23. Taken from the record's
 * creation timestamp (the moment the student sat down and logged), not from
 * the session date. ISO strings are instants, so new Date(...).getHours() is
 * deterministic across timezones - tests pin it safely.
 */
export function buildHourHistogram(records: SessionRecord[]): number[] {
  const bins = new Array(24).fill(0)
  for (const r of records) {
    const d = new Date(r.createdAt)
    if (Number.isFinite(d.getTime())) bins[d.getHours()] += 1
  }
  return bins
}

/** The hour (or hour range) with the most logged sessions, for the copy line. */
export function peakHourLabel(histogram: number[]): string {
  let best = -1
  let bestCount = 0
  for (let h = 0; h < 24; h++) {
    if (histogram[h] > bestCount) {
      best = h
      bestCount = histogram[h]
    }
  }
  if (best < 0) return 'No sessions yet'
  const fmt = (h: number) => `${((h + 11) % 12) + 1}${h < 12 ? 'am' : 'pm'}`
  return `${fmt(best)}-${fmt(best + 1)}`
}

// ---- weekly confidence trend ----

export interface ConfidencePoint {
  /** The last day of the rolling week the average covers. */
  date: string
  average: number | null
}

/**
 * Average confidence per rolling 7-day window for the last `weeks` weeks
 * (oldest first). null when a window has no sessions - rendered as a gap in
 * the line chart rather than a misleading 0.
 */
export function buildWeeklyConfidence(
  records: SessionRecord[],
  today: string,
  weeks = 8
): ConfidencePoint[] {
  const out: ConfidencePoint[] = []
  for (let w = weeks - 1; w >= 0; w--) {
    const end = addDays(today, -7 * w)
    const start = addDays(end, -6)
    const inWindow = records.filter((r) => r.date >= start && r.date <= end)
    const average =
      inWindow.length > 0
        ? Math.round(
            (inWindow.reduce((s, r) => s + r.confidence, 0) / inWindow.length) * 10
          ) / 10
        : null
    out.push({ date: end, average })
  }
  return out
}

// ---- subject share (all time) ----

export interface SubjectShare {
  subject: string
  minutes: number
  percent: number
}

/** All-time minutes share per subject, biggest first, percentages rounded. */
export function buildSubjectShare(records: SessionRecord[]): SubjectShare[] {
  const byKey = new Map<string, { display: string; minutes: number; lastDate: string }>()
  for (const r of records) {
    const key = r.subject.trim().toLowerCase()
    const entry = byKey.get(key)
    if (entry) {
      entry.minutes += r.minutes
      if (r.date >= entry.lastDate) entry.display = r.subject.trim()
    } else {
      byKey.set(key, { display: r.subject.trim(), minutes: r.minutes, lastDate: r.date })
    }
  }
  const total = records.reduce((s, r) => s + r.minutes, 0)
  return [...byKey.values()]
    .map((e) => ({
      subject: e.display,
      minutes: e.minutes,
      percent: total > 0 ? Math.round((e.minutes / total) * 100) : 0,
    }))
    .sort((a, b) => b.minutes - a.minutes || a.subject.localeCompare(b.subject))
}

// ---- lifetime stats ----

export interface LifetimeStats {
  totalMinutes: number
  totalSessions: number
  activeDays: number
  avgSessionMinutes: number
  avgConfidence: number | null
  bestDay: DaySeriesPoint | null
  totalReviews: number
  cardCount: number
  dueCount: number
  masteredCount: number
}

/** The headline numbers for the Insights stat row (all-time, no windows). */
export function computeLifetimeStats(
  records: SessionRecord[],
  reviews: CardReview[],
  flashcards: Flashcard[],
  today: string
): LifetimeStats {
  const totalMinutes = records.reduce((s, r) => s + r.minutes, 0)
  const minutesByDate = new Map<string, number>()
  let confidenceSum = 0
  for (const r of records) {
    minutesByDate.set(r.date, (minutesByDate.get(r.date) ?? 0) + r.minutes)
    confidenceSum += r.confidence
  }
  let bestDay: DaySeriesPoint | null = null
  for (const [date, minutes] of minutesByDate) {
    if (!bestDay || minutes > bestDay.minutes) bestDay = { date, minutes }
  }
  return {
    totalMinutes,
    totalSessions: records.length,
    activeDays: minutesByDate.size,
    avgSessionMinutes: records.length > 0 ? Math.round(totalMinutes / records.length) : 0,
    avgConfidence: records.length > 0 ? Math.round((confidenceSum / records.length) * 10) / 10 : null,
    bestDay,
    totalReviews: reviews.length,
    cardCount: flashcards.length,
    dueCount: flashcards.filter((c) => c.dueDate <= today).length,
    masteredCount: flashcards.filter((c) => c.intervalDays >= 21).length,
  }
}

// ---- CSV export ----

/** The CSV column order - documented in the Insights UI. */
export const CSV_COLUMNS = [
  'id',
  'date',
  'subject',
  'minutes',
  'confidence',
  'createdAt',
  'updatedAt',
] as const

/** Escape one CSV cell (RFC 4180: quote when needed, double the quotes). */
function csvCell(value: string): string {
  // CSV formula injection: a cell starting with =, +, -, @ (or a tab/CR) is
  // executed as a formula when the export is opened in Excel or LibreOffice.
  // Prefixing an apostrophe forces spreadsheet apps to treat it as text.
  // Re-importing such a cell keeps the apostrophe as part of the subject -
  // an acceptable trade for a cell only a hostile subject name can produce.
  const guarded = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value
  if (/[",\n\r]/.test(guarded)) return `"${guarded.replace(/"/g, '""')}"`
  return guarded
}

/**
 * Render all sessions as CSV, newest first (the same order History shows).
 * Dates stay 'YYYY-MM-DD'; timestamps stay ISO. Byte-safe for subjects with
 * commas, quotes or newlines.
 */
export function toCsv(records: SessionRecord[]): string {
  const sorted = [...records].sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? 1 : -1
    return a.createdAt < b.createdAt ? 1 : -1
  })
  const lines = [
    CSV_COLUMNS.join(','),
    ...sorted.map((r) =>
      [r.id, r.date, r.subject, String(r.minutes), String(r.confidence), r.createdAt, r.updatedAt]
        .map(csvCell)
        .join(',')
    ),
  ]
  return lines.join('\n')
}
