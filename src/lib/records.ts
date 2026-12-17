// Personal records (Wave 2): lifetime superlatives computed purely from the
// stored records + review log. Everything here is derived on demand - nothing
// is cached or persisted - and every function is pure/deterministic so it can
// be unit-tested against fixed fixtures (no Date.now anywhere).

import type { StudyData } from './types.ts'
import { diffDays } from './week.ts'

/** The lifetime superlatives shown on the Insights tab. */
export interface PersonalBests {
  totalSessions: number
  totalMinutes: number
  /** Unique calendar dates with at least one logged session. */
  studyDays: number
  /** Longest run of consecutive study days, ever. 0 when none. */
  longestStreakDays: number
  /** The most recent date inside the longest streak (or null). */
  longestStreakEnd: string | null
  /** Biggest single-day total, in minutes. 0 when none. */
  bestDayMinutes: number
  /** The date of the best day (earliest date wins ties), or null. */
  bestDayDate: string | null
  /** Biggest rolling 7-day window total, in minutes. 0 when none. */
  biggest7DaysMinutes: number
  /** The last date of the best 7-day window, or null. */
  biggest7DaysEnd: string | null
  /** The single biggest logged session, in minutes. 0 when none. */
  biggestSessionMinutes: number
  biggestSessionSubject: string | null
  biggestSessionDate: string | null
  /** Sessions logged automatically by finished Focus blocks. */
  timerBlocks: number
  /** Mean session length in minutes, rounded. 0 when no sessions. */
  averageSessionMinutes: number
  /** Most card reviews logged in a single day. 0 when none. */
  mostReviewsInDay: number
}

function minutesByDate(data: StudyData): Map<string, number> {
  const map = new Map<string, number>()
  for (const r of data.records) {
    map.set(r.date, (map.get(r.date) ?? 0) + r.minutes)
  }
  return map
}

function uniqueSortedDates(map: Map<string, number>): string[] {
  return [...map.keys()].sort()
}

export function computePersonalBests(data: StudyData): PersonalBests {
  const totalSessions = data.records.length
  const totalMinutes = data.records.reduce((sum, r) => sum + r.minutes, 0)

  const byDate = minutesByDate(data)
  const dates = uniqueSortedDates(byDate)

  // Best day: earliest date wins ties.
  let bestDayMinutes = 0
  let bestDayDate: string | null = null
  for (const date of dates) {
    const minutes = byDate.get(date) ?? 0
    if (minutes > bestDayMinutes) {
      bestDayMinutes = minutes
      bestDayDate = date
    }
  }

  // Longest streak of consecutive study days.
  let longestStreakDays = 0
  let longestStreakEnd: string | null = null
  let runStart = 0
  for (let i = 0; i < dates.length; i++) {
    if (i > 0 && diffDays(dates[i - 1], dates[i]) === 1) {
      // still consecutive
    } else {
      runStart = i
    }
    const runLength = i - runStart + 1
    if (runLength > longestStreakDays) {
      longestStreakDays = runLength
      longestStreakEnd = dates[i]
    }
  }

  // Biggest rolling 7-day window (inclusive ends, spans <= 7 calendar days).
  let biggest7DaysMinutes = 0
  let biggest7DaysEnd: string | null = null
  let windowSum = 0
  let j = 0
  for (let i = 0; i < dates.length; i++) {
    windowSum += byDate.get(dates[i]) ?? 0
    while (j < i && diffDays(dates[j], dates[i]) > 6) {
      windowSum -= byDate.get(dates[j]) ?? 0
      j++
    }
    if (windowSum > biggest7DaysMinutes) {
      biggest7DaysMinutes = windowSum
      biggest7DaysEnd = dates[i]
    }
  }

  // Biggest single session.
  let biggestSessionMinutes = 0
  let biggestSessionSubject: string | null = null
  let biggestSessionDate: string | null = null
  for (const r of data.records) {
    if (r.minutes > biggestSessionMinutes) {
      biggestSessionMinutes = r.minutes
      biggestSessionSubject = r.subject
      biggestSessionDate = r.date
    }
  }

  // Most reviews in one day.
  const reviewsByDate = new Map<string, number>()
  for (const v of data.reviews) {
    reviewsByDate.set(v.date, (reviewsByDate.get(v.date) ?? 0) + 1)
  }
  let mostReviewsInDay = 0
  for (const count of reviewsByDate.values()) {
    if (count > mostReviewsInDay) mostReviewsInDay = count
  }

  return {
    totalSessions,
    totalMinutes,
    studyDays: dates.length,
    longestStreakDays,
    longestStreakEnd,
    bestDayMinutes,
    bestDayDate,
    biggest7DaysMinutes,
    biggest7DaysEnd,
    biggestSessionMinutes,
    biggestSessionSubject,
    biggestSessionDate,
    timerBlocks: data.records.filter((r) => r.source === 'timer').length,
    averageSessionMinutes: totalSessions === 0 ? 0 : Math.round(totalMinutes / totalSessions),
    mostReviewsInDay,
  }
}
