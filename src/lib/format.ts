// One formatting helper used everywhere for time amounts (blueprint Section 7.3).
//  - Whole numbers: "7 hours" (singular: "1 hour")
//  - Fractions: "3h 45m" (hours + remainder minutes)
//  - Under an hour: "45m"
// All computation happens in whole minutes so floating point can never corrupt
// the labels.

/** Format a number of minutes: 60 -> "1 hour", 180 -> "3 hours", 225 -> "3h 45m", 45 -> "45m". */
export function formatMinutes(totalMinutes: number): string {
  const m = Math.max(0, Math.round(totalMinutes))
  if (m === 0) return '0m'
  const h = Math.floor(m / 60)
  const rem = m % 60
  if (h === 0) return `${rem}m`
  if (rem === 0) return h === 1 ? '1 hour' : `${h} hours`
  return `${h}h ${rem}m`
}

/** Format a number of hours (a goal or a gap) through the same rule. */
export function formatHours(hours: number): string {
  return formatMinutes(hours * 60)
}

/**
 * The logged-hours part of the progress label. Per the blueprint the label
 * reads "3 of 10 hours" (whole hours) or "3h 45m of 10 hours" (fractional),
 * so whole amounts render bare ("3"), fractions keep the compact style.
 */
export function formatLoggedPart(totalMinutes: number): string {
  const m = Math.max(0, Math.round(totalMinutes))
  const h = Math.floor(m / 60)
  const rem = m % 60
  if (m === 0) return '0'
  if (h === 0) return `${rem}m`
  if (rem === 0) return `${h}`
  return `${h}h ${rem}m`
}

/** The full progress label, e.g. "3 of 10 hours" or "3h 45m of 10 hours". */
export function formatProgressLabel(totalMinutes: number, goalHours: number): string {
  return `${formatLoggedPart(totalMinutes)} of ${goalHours} hours`
}
