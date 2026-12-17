// SM-2 spaced repetition (Pro tier) - the algorithm behind Anki's "gold
// standard" scheduling, adapted to whole-day granularity.
//
// Every card carries the classic SM-2 state: an ease factor (how well you know
// it), the current interval, and counters. A review is one of four buttons:
//   again - you forgot it: the repetition chain resets and the card stays due
//           today (lapses++)
//   hard  - correct but shaky: grows the interval by ~0.7x the eased value
//   good  - the normal success path: classic SM-2 growth (1 -> 6 -> interval*ease)
//   easy  - trivial: +0.10 ease, interval multiplied 1.25x on top of the ease
//
// The ease factor itself follows the canonical SM-2 update
//   EF' = EF + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02))
// with q = 2, 3, 4, 5 for again / hard / good / easy, clamped to [1.3, 3.0].
// All of it is pure and unit-tested: same ratings in, same schedule out.

import { addDays } from './week.ts'
import type { CardRating, Flashcard } from './types.ts'

export const NEW_CARD_EASE = 2.5
export const MIN_EASE = 1.3
export const MAX_EASE = 3.0

/** Canonical SM-2 ease delta for each rating (q = 2, 3, 4, 5). */
export const EASE_DELTA: Record<CardRating, number> = {
  again: -0.32,
  hard: -0.14,
  good: 0,
  easy: 0.1,
}

/** Extra interval multiplier for the non-classic ratings. */
const GROWTH_FACTOR: Record<CardRating, number> = {
  again: 0, // never used: again does not grow
  hard: 0.7,
  good: 1,
  easy: 1.25,
}

function round1(n: number): number {
  return Math.round(n * 100) / 100
}

/** Clamp an ease factor into the legal SM-2 range, rounded to 2 decimals. */
export function clampEase(ease: number): number {
  return round1(Math.min(MAX_EASE, Math.max(MIN_EASE, ease)))
}

/**
 * The next interval (in whole days) after a successful (non-again) review.
 * Classic SM-2 ladder with Anki-style modifiers:
 *   first success:  1 day (easy: 3)
 *   second success: 6 days (hard: 4, easy: 8)
 *   later:          max(previous + 1, round(previous * ease * factor))
 */
export function nextInterval(
  card: Pick<Flashcard, 'ease' | 'intervalDays' | 'reps'>,
  rating: Exclude<CardRating, 'again'>
): number {
  const reps = card.reps + 1
  if (reps === 1) return rating === 'easy' ? 3 : 1
  if (reps === 2) return rating === 'hard' ? 4 : rating === 'easy' ? 8 : 6
  const grown = Math.round(card.intervalDays * card.ease * GROWTH_FACTOR[rating])
  return Math.max(card.intervalDays + 1, grown, 1)
}

/**
 * Apply one review to a card. Pure: returns the updated card, never mutates.
 * `today` is injected so tests (and the timer-proof demo) can pin the date.
 */
export function reviewCard(card: Flashcard, rating: CardRating, today: string): Flashcard {
  const ease = clampEase(card.ease + EASE_DELTA[rating])

  if (rating === 'again') {
    return {
      ...card,
      ease,
      intervalDays: 0,
      // Due again today - the queue keeps serving it until it sticks.
      dueDate: today,
      reps: 0,
      lapses: card.lapses + 1,
      lastReviewedAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    }
  }

  const reps = card.reps + 1
  // Canonical SM-2: the UPDATED ease factor schedules the next interval.
  const intervalDays = nextInterval({ ...card, ease }, rating)
  return {
    ...card,
    ease,
    intervalDays,
    dueDate: addDays(today, intervalDays),
    reps,
    lapses: card.lapses,
    lastReviewedAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  }
}

/** A card is due when its scheduled date has arrived (or passed). */
export function isDue(card: Flashcard, today: string): boolean {
  return card.dueDate <= today
}

/** Sort due cards worst-first: most overdue, then most lapsed, then A-Z. */
export function sortDueFirst(cards: Flashcard[]): Flashcard[] {
  return [...cards].sort(
    (a, b) =>
      a.dueDate.localeCompare(b.dueDate) ||
      b.lapses - a.lapses ||
      a.createdAt.localeCompare(b.createdAt)
  )
}

/** The fresh SM-2 state for a brand-new card (due immediately). */
export function newCardSchedule(today: string): {
  ease: number
  intervalDays: number
  dueDate: string
  reps: number
  lapses: number
  lastReviewedAt: string | null
} {
  return {
    ease: NEW_CARD_EASE,
    intervalDays: 0,
    dueDate: today,
    reps: 0,
    lapses: 0,
    lastReviewedAt: null,
  }
}

/**
 * A card counts as "mastered" once its interval stretches past three weeks -
 * long enough that SM-2 is confident the memory is durable.
 */
export function isMastered(card: Flashcard): boolean {
  return card.intervalDays >= 21
}
