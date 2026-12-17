// Weekly review (Wave 3): the AI "weekly review" card on the Insights page.
// A review is disposable coaching material, NOT study data - exactly like the
// study plan it persists under its own localStorage satellite key and never
// rides inside the StudyData snapshot or a cloud backup. Pure helpers live
// here (normalizeReview / buildRuleReview) so they can be unit-tested without
// a browser; the thin localStorage read/write wrappers are separate.

import type { CoachSummary } from './coach.ts'
import { formatHours, formatMinutes } from './format.ts'
import { isRealCalendarDate, parseDateStr } from './week.ts'

export const REVIEW_STORAGE_KEY = 'studysprint.review'

export interface WeeklyReview {
  createdAt: string
  text: string
  /** 'ai' = the LLM wrote it, 'rules' = the offline rule table did. */
  source: 'ai' | 'rules'
}

export interface ReviewSignals {
  summary: CoachSummary
  thisWeekMinutes: number
  /** The previous rolling week ([today-13, today-7]) - the week-over-week comparison. */
  lastWeekMinutes: number
  daysStudiedThisWeek: number
  bestDayDate: string | null
  bestDayMinutes: number | null
  topSubjectName: string | null
  topSubjectMinutes: number
}

/** Reviews stay short: the same length cap the server enforces before replying. */
const MAX_TEXT = 1200

/**
 * Defensively normalize anything the server (or an old localStorage entry)
 * produced into a valid WeeklyReview, or null when there is nothing usable -
 * a corrupt entry is dropped, never surfaced (normalizePlan's philosophy).
 * createdAt must be a real non-empty string: the current time is only ever
 * stamped where current time is allowed (handlers, effects, the server), so
 * normalizeReview itself stays pure and never invents a timestamp.
 */
export function normalizeReview(raw: unknown): WeeklyReview | null {
  if (typeof raw !== 'object' || raw === null) return null
  const r = raw as Record<string, unknown>
  if (typeof r.text !== 'string' || !r.text.trim()) return null
  if (typeof r.createdAt !== 'string' || !r.createdAt.trim()) return null
  return {
    createdAt: r.createdAt,
    text: r.text.trim().slice(0, MAX_TEXT),
    // Anything that is not exactly 'ai' is honestly relabeled as rules.
    source: r.source === 'ai' ? 'ai' : 'rules',
  }
}

/**
 * '2026-01-10' -> 'Sat 10 Jan'. Parsing a FIXED stored date string is
 * deterministic (never the current time), the same trick the Insights page
 * uses for its record labels - and a non-date string shows itself rather
 * than crashing the whole review.
 */
function formatBestDay(dateStr: string): string {
  if (!isRealCalendarDate(dateStr)) return dateStr
  return parseDateStr(dateStr).toLocaleDateString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  })
}

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1)
}

/**
 * The deterministic, offline weekly review: the same signals the AI route
 * gets, composed by plain rules instead of a language model. 3-6 sentences,
 * second person, warm but honest, always exactly ONE concrete suggestion for
 * the coming week. No em dashes anywhere - plain hyphens and periods only.
 */
export function buildRuleReview(signals: ReviewSignals): string {
  const { summary } = signals
  const weak = summary.weakestSubject
  const neglected = summary.neglectList[0]
  // The most urgent subject to act on: weakest first, else the longest-neglected.
  const focusName = weak ? weak.subject : neglected ? neglected.subject : null
  const parts: string[] = []

  // ---- zero-week variant: gentle, one small step, still uses the signals ----
  if (signals.thisWeekMinutes === 0) {
    parts.push('Nothing was logged this week - no judgement, weeks like that happen.')
    if (weak) {
      parts.push(
        `${weak.subject} is still your weakest subject at ${weak.confidence} out of 5 confidence.`
      )
    } else if (neglected) {
      parts.push(`${neglected.subject} has now gone ${neglected.days} days without a session.`)
    } else {
      parts.push(`Your ${summary.goalHours} hour weekly goal is untouched and waiting.`)
    }
    parts.push(
      focusName
        ? `Next week, start with a single 25 minute ${focusName} session on Monday - one entry restarts the habit.`
        : 'Next week, log one 25 minute session on any subject - one entry restarts the habit.'
    )
    return parts.join(' ')
  }

  // ---- the week-over-week comparison ----
  if (signals.lastWeekMinutes === 0) {
    parts.push(
      `You studied ${formatMinutes(signals.thisWeekMinutes)} this week - last week had nothing logged, so this is a fresh start.`
    )
  } else if (signals.thisWeekMinutes > signals.lastWeekMinutes) {
    parts.push(
      `You studied ${formatMinutes(signals.thisWeekMinutes)} this week - up ${formatMinutes(signals.thisWeekMinutes - signals.lastWeekMinutes)} from last week.`
    )
  } else if (signals.thisWeekMinutes < signals.lastWeekMinutes) {
    parts.push(
      `You studied ${formatMinutes(signals.thisWeekMinutes)} this week - down ${formatMinutes(signals.lastWeekMinutes - signals.thisWeekMinutes)} from last week.`
    )
  } else {
    parts.push(
      `You studied ${formatMinutes(signals.thisWeekMinutes)} this week - about the same as last week.`
    )
  }

  // ---- best day + top subject (one sentence when both are present) ----
  const highlights: string[] = []
  if (signals.bestDayMinutes !== null && signals.bestDayMinutes > 0) {
    highlights.push(
      signals.bestDayDate
        ? `your best day was ${formatBestDay(signals.bestDayDate)} with ${formatMinutes(signals.bestDayMinutes)}`
        : `your best single day was worth ${formatMinutes(signals.bestDayMinutes)}`
    )
  }
  if (signals.topSubjectName !== null) {
    highlights.push(
      `${signals.topSubjectName} led the week with ${formatMinutes(signals.topSubjectMinutes)}`
    )
  }
  if (highlights.length > 0) {
    parts.push(`${capitalize(highlights.join(', and '))}.`)
  }

  // ---- the weakest or most neglected subject (weakest wins) ----
  if (weak) {
    parts.push(
      `${weak.subject} is your weakest subject right now - confidence there sits at ${weak.confidence} out of 5.`
    )
  } else if (neglected) {
    parts.push(`${neglected.subject} has gone ${neglected.days} days without a session.`)
  }

  // ---- goal pacing ----
  if (summary.goalReached) {
    parts.push(`You reached your ${summary.goalHours} hour weekly goal - a genuinely strong week.`)
  } else if (summary.remainingMinutes > 0) {
    parts.push(
      `You are ${formatMinutes(summary.remainingMinutes)} short of your ${summary.goalHours} hour weekly goal.`
    )
  }

  // ---- the streak (only notable from two days up) ----
  const streakDays = summary.streakDays ?? 0
  if (streakDays >= 2) {
    parts.push(`You are on a ${streakDays}-day study streak.`)
  }

  // ---- exactly ONE concrete suggestion, built from the most urgent signal ----
  if (focusName) {
    parts.push(`Next week, book a 30 minute ${focusName} block early in the week and protect it.`)
  } else if (!summary.goalReached && summary.remainingMinutes > 0) {
    parts.push(
      `Next week, aim for about ${formatHours(summary.remainingMinutes / 7 / 60)} a day and the goal takes care of itself.`
    )
  } else {
    parts.push(
      'Next week, add one extra 30 minute session on the subject you enjoy most and see how it feels.'
    )
  }

  return parts.join(' ')
}

// ---- thin localStorage wrappers (browser only, best-effort) ----

export function loadReview(): WeeklyReview | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = window.localStorage.getItem(REVIEW_STORAGE_KEY)
    if (!raw) return null
    const review = normalizeReview(JSON.parse(raw))
    if (!review) {
      // A corrupt entry is stripped so it can never resurface.
      window.localStorage.removeItem(REVIEW_STORAGE_KEY)
    }
    return review
  } catch {
    return null
  }
}

export function saveReview(review: WeeklyReview): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(REVIEW_STORAGE_KEY, JSON.stringify(review))
  } catch {
    // Review persistence is best-effort, like the plan and the coach chat.
  }
}

export function clearReview(): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.removeItem(REVIEW_STORAGE_KEY)
  } catch {
    // Best-effort.
  }
}
