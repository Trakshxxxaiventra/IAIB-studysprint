// The rolling-week helper - the most operationally important code in the app
// (blueprint Section 4.4). "This week" = the last 7 days INCLUDING today:
// a rolling window [today - 6, today], anchored on today.
//
// Every date here is a local-calendar 'YYYY-MM-DD' string. Never UTC:
// toISOString() would silently move late-night sessions between days.

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

/** Format a Date as a local 'YYYY-MM-DD' string (never toISOString/UTC). */
export function toLocalDateStr(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

/** Today as a local 'YYYY-MM-DD' string. */
export function todayStr(): string {
  return toLocalDateStr(new Date())
}

/** Parse a 'YYYY-MM-DD' string into a local Date (midnight local time). */
export function parseDateStr(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number)
  return new Date(y, m - 1, d)
}

/** Add (or subtract) whole days from a 'YYYY-MM-DD' string. */
export function addDays(dateStr: string, days: number): string {
  const d = parseDateStr(dateStr)
  d.setDate(d.getDate() + days)
  return toLocalDateStr(d)
}

/** Shape check only: does the string look like 'YYYY-MM-DD'? */
export function looksLikeDateStr(s: string): boolean {
  return typeof s === 'string' && DATE_RE.test(s)
}

/**
 * Real-calendar check: the string must be 'YYYY-MM-DD' AND the date must
 * actually exist (rejects 31 February, 2027-13-40, day 0, month 13, ...).
 */
export function isRealCalendarDate(s: string): boolean {
  if (!looksLikeDateStr(s)) return false
  const [y, m, d] = s.split('-').map(Number)
  const dt = new Date(y, m - 1, d)
  return (
    dt.getFullYear() === y &&
    dt.getMonth() === m - 1 &&
    dt.getDate() === d &&
    m >= 1 && m <= 12 &&
    d >= 1 && d <= 31
  )
}

/** Whole days from `from` to `to` (positive when `to` is later). */
export function diffDays(from: string, to: string): number {
  const a = parseDateStr(from)
  const b = parseDateStr(to)
  // Round to guard against DST shifts (23h / 25h days).
  return Math.round((b.getTime() - a.getTime()) / 86_400_000)
}

/**
 * Is a session inside the rolling week? The window is [today - 6, today] -
 * the last 7 days including today, per the official rules ("This week means
 * the last 7 days, including today and the 6 days before it").
 */
export function isInRollingWeek(dateStr: string, today: string): boolean {
  return dateStr >= addDays(today, -6) && dateStr <= today
}

/** The window start (today - 6) as a 'YYYY-MM-DD' string. */
export function rollingWeekStart(today: string): string {
  return addDays(today, -6)
}
