// Daily quests (Pro tier): three concrete goals that reset every day, derived
// PURELY from the data the app already stores - nothing extra is tracked, so
// quests stay honest across devices, restores and the demo seed. A record with
// source 'timer' is a finished Focus block; reviews with today's date are card
// ratings. Everything recomputes live like the rest of the dashboard.

import type { CardReview, SessionRecord } from './types.ts'
import { formatMinutes } from './format.ts'

export type QuestId = 'log-time' | 'review-cards' | 'focus-blocks'

export interface Quest {
  id: QuestId
  /** Short imperative title, e.g. "Log 30 study minutes". */
  title: string
  /** One-line why/hint shown under the title. */
  hint: string
  /** Target value to hit (progress is capped at target for display). */
  target: number
  /** Current progress today. */
  progress: number
  /** progress >= target. */
  done: boolean
  /** Progress label, e.g. "18 of 30 minutes" / "7 of 10 cards". */
  progressLabel: string
}

export const LOG_TIME_TARGET_MINUTES = 30
export const REVIEW_CARDS_TARGET = 10
export const FOCUS_BLOCKS_TARGET = 2

function clampProgress(progress: number): number {
  return Math.max(0, progress)
}

/**
 * Compute today's three quests. `today` is the local date string so the caller
 * (the provider/dashboard) controls the clock, matching every other lib.
 */
export function computeQuests(
  records: SessionRecord[],
  reviews: CardReview[],
  today: string
): Quest[] {
  const todaysRecords = records.filter((r) => r.date === today)
  const minutesToday = todaysRecords.reduce((sum, r) => sum + r.minutes, 0)
  const reviewsToday = reviews.filter((v) => v.date === today).length
  const focusBlocksToday = todaysRecords.filter((r) => r.source === 'timer').length

  const time = clampProgress(minutesToday)
  const cards = clampProgress(reviewsToday)
  const blocks = clampProgress(focusBlocksToday)

  return [
    {
      id: 'log-time',
      title: `Log ${LOG_TIME_TARGET_MINUTES} study minutes`,
      hint: 'Any mix of manual sessions and Focus blocks counts.',
      target: LOG_TIME_TARGET_MINUTES,
      progress: time,
      done: time >= LOG_TIME_TARGET_MINUTES,
      progressLabel: `${Math.min(time, LOG_TIME_TARGET_MINUTES)} of ${LOG_TIME_TARGET_MINUTES} minutes`,
    },
    {
      id: 'review-cards',
      title: `Review ${REVIEW_CARDS_TARGET} flashcards`,
      hint: 'Ratings feed SM-2 scheduling and earn XP.',
      target: REVIEW_CARDS_TARGET,
      progress: cards,
      done: cards >= REVIEW_CARDS_TARGET,
      progressLabel: `${Math.min(cards, REVIEW_CARDS_TARGET)} of ${REVIEW_CARDS_TARGET} cards`,
    },
    {
      id: 'focus-blocks',
      title: `Finish ${FOCUS_BLOCKS_TARGET} Focus blocks`,
      hint: 'A finished Pomodoro block logs itself automatically.',
      target: FOCUS_BLOCKS_TARGET,
      progress: blocks,
      done: blocks >= FOCUS_BLOCKS_TARGET,
      progressLabel: `${Math.min(blocks, FOCUS_BLOCKS_TARGET)} of ${FOCUS_BLOCKS_TARGET} blocks`,
    },
  ]
}

/** True when every quest is done - the "perfect study day". */
export function allQuestsDone(quests: Quest[]): boolean {
  return quests.length > 0 && quests.every((q) => q.done)
}

/** Total minutes logged today (used by the panel footer). */
export function minutesToday(records: SessionRecord[], today: string): number {
  return records.filter((r) => r.date === today).reduce((sum, r) => sum + r.minutes, 0)
}

/** "45m today" style summary for the quest panel footer. */
export function questFooterLabel(records: SessionRecord[], today: string): string {
  return `${formatMinutes(minutesToday(records, today))} logged today`
}
