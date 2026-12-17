// Wave 3: the daily study reminder. This module holds the pure decision logic
// (is the reminder due right now? what should the message say?) plus the thin
// localStorage wrapper for the once-per-day dedupe key. The background
// component that actually fires notifications lives in
// components/ReminderService.tsx; the Settings card that flips the switch
// lives in app/settings/page.tsx.
//
// Everything here is deterministic and browser-free except the explicit
// storage wrappers, so node --test can pin the rules without a DOM.

import { formatMinutes } from './format.ts'
import { toLocalDateStr } from './week.ts'

/**
 * localStorage key holding { lastDate } - the local 'YYYY-MM-DD' of the last
 * day a reminder actually fired. One reminder per local day, ever.
 */
export const REMINDER_STORAGE_KEY = 'studysprint.reminder'

/**
 * Split a validated 'HH:MM' reminder time into numbers. The accessor in
 * validation.ts never produces junk, but stay defensive anyway: a bad string
 * falls back to midnight instead of NaN-ing the comparison.
 */
export function parseReminderTime(time: string): { hours: number; minutes: number } {
  const [rawHours, rawMinutes] = time.split(':')
  const hours = Number(rawHours)
  const minutes = Number(rawMinutes)
  return {
    hours: Number.isInteger(hours) && hours >= 0 && hours <= 23 ? hours : 0,
    minutes: Number.isInteger(minutes) && minutes >= 0 && minutes <= 59 ? minutes : 0,
  }
}

/**
 * Pure decision: should the daily reminder fire at this moment? True when the
 * reminder is on, the local time of day has reached the chosen time, and it
 * has not already fired today. All date logic is local-calendar (the same
 * toLocalDateStr rule week.ts uses everywhere) - never UTC, so a late-night
 * reminder never jumps across days.
 */
export function reminderDue(
  enabled: boolean,
  time: string,
  lastDate: string | null,
  now: Date
): boolean {
  if (!enabled) return false
  const { hours, minutes } = parseReminderTime(time)
  const nowMinutes = now.getHours() * 60 + now.getMinutes()
  if (nowMinutes < hours * 60 + minutes) return false
  // Dedupe: at most one reminder per local day.
  if (lastDate === toLocalDateStr(now)) return false
  return true
}

/**
 * The dashboard slice the message builder needs - exactly the core of the
 * coach's CoachSummary (lib/coach.ts), extracted the same way CoachPanel
 * does it, so the reminder and the coach can never tell two different
 * stories about the same week.
 */
export interface ReminderSummary {
  remainingMinutes: number
  goalReached: boolean
  goalHours: number
  weakestSubject: { subject: string; confidence: number } | null
  neglectList: { subject: string; days: number }[]
  streakDays: number
}

/**
 * Build the notification body from real numbers - every figure comes from the
 * recalculate engine, never from a canned phrase. Deterministic: the same
 * dashboard always produces the same sentence, so the tests pin it exactly.
 */
export function buildReminderMessage(s: ReminderSummary): string {
  // Gap branch: the goal is unmet and the engine says exactly how much is left.
  if (!s.goalReached && s.remainingMinutes > 0) {
    // Name the most neglected subject first, else the weakest, else stay
    // generic - a fresh account has neither signal.
    const neglected = s.neglectList[0]
    const subject = neglected?.subject ?? s.weakestSubject?.subject ?? 'your weakest subject'
    let message =
      `You're ${formatMinutes(s.remainingMinutes)} short of this week's goal - ` +
      `30 minutes of ${subject} tonight would close some of the gap.`
    // The neglect prefix only earns its place once the subject really has
    // been sitting untouched for a couple of days.
    if (neglected && neglected.days >= 2) {
      message = `${neglected.subject} hasn't been studied for ${neglected.days} days. ${message}`
    }
    return message
  }
  // Goal reached (or the impossible zero-gap state): congratulate, and only
  // nudge the streak when there is actually a streak to keep alive.
  if (s.streakDays >= 2) {
    return `Weekly goal reached - great pace. A short review session keeps your ${s.streakDays}-day streak alive.`
  }
  return 'Weekly goal reached - great pace.'
}

/** Read the dedupe state. Browser-guarded, best-effort (mirrors lib/plan.ts). */
export function loadReminderState(): { lastDate: string | null } {
  if (typeof window === 'undefined') return { lastDate: null }
  try {
    const raw = window.localStorage.getItem(REMINDER_STORAGE_KEY)
    if (!raw) return { lastDate: null }
    const parsed = JSON.parse(raw) as { lastDate?: unknown }
    return { lastDate: typeof parsed.lastDate === 'string' ? parsed.lastDate : null }
  } catch {
    return { lastDate: null }
  }
}

/** Persist the local day a reminder just fired (the once-per-day marker). */
export function saveReminderDate(date: string): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(REMINDER_STORAGE_KEY, JSON.stringify({ lastDate: date }))
  } catch {
    // Best-effort like every storage wrapper: a full quota must never break
    // the reminder, let alone the app.
  }
}

/** True only in a real browser that implements the Notification API. */
export function remindersSupported(): boolean {
  return typeof window !== 'undefined' && typeof Notification !== 'undefined'
}
