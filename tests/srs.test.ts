// SM-2 spaced repetition (Pro tier) - pinned against the classic algorithm.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  clampEase,
  isDue,
  isMastered,
  nextInterval,
  reviewCard,
  sortDueFirst,
} from '../src/lib/srs.ts'
import type { Flashcard } from '../src/lib/types.ts'

const TODAY = '2026-12-09'

function card(overrides: Partial<Flashcard> = {}): Flashcard {
  return {
    id: 'c1',
    subject: 'Maths',
    front: 'Q',
    back: 'A',
    ease: 2.5,
    intervalDays: 0,
    dueDate: TODAY,
    reps: 0,
    lapses: 0,
    lastReviewedAt: null,
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-01T10:00:00.000Z',
    ...overrides,
  }
}

test('ease delta follows the canonical SM-2 formula, clamped at 1.3', () => {
  assert.equal(clampEase(2.5 - 0.32), 2.18) // again
  assert.equal(clampEase(2.5 - 0.14), 2.36) // hard
  assert.equal(clampEase(2.5 + 0), 2.5) // good
  assert.equal(clampEase(2.5 + 0.1), 2.6) // easy
  assert.equal(clampEase(1.2), 1.3)
  assert.equal(clampEase(3.5), 3)
})

test('first Good review: 1-day interval, due tomorrow', () => {
  const after = reviewCard(card(), 'good', TODAY)
  assert.equal(after.intervalDays, 1)
  assert.equal(after.dueDate, '2026-12-10')
  assert.equal(after.reps, 1)
  assert.equal(after.lapses, 0)
  assert.equal(after.ease, 2.5)
})

test('first Easy review jumps to 3 days; second success to the classic 6', () => {
  const easy = reviewCard(card(), 'easy', TODAY)
  assert.equal(easy.intervalDays, 3)
  const thenGood = reviewCard(easy, 'good', '2026-12-12')
  assert.equal(thenGood.intervalDays, 6)
  assert.equal(thenGood.dueDate, '2026-12-18')
})

test('second success ladder: hard 4, good 6, easy 8', () => {
  const once = card({ reps: 1, intervalDays: 1 })
  assert.equal(nextInterval(once, 'hard'), 4)
  assert.equal(nextInterval(once, 'good'), 6)
  assert.equal(nextInterval(once, 'easy'), 8)
})

test('later intervals grow by the UPDATED ease factor and never shrink', () => {
  const c = card({ reps: 3, intervalDays: 10, ease: 2.5 })
  const afterGood = reviewCard(c, 'good', TODAY)
  assert.equal(afterGood.intervalDays, 25) // round(10 * 2.5)
  const afterHard = reviewCard(c, 'hard', TODAY)
  assert.equal(afterHard.intervalDays, 17) // ease 2.36: round(10 * 2.36 * 0.7)
  const afterEasy = reviewCard(c, 'easy', TODAY)
  assert.equal(afterEasy.intervalDays, 33) // ease 2.6: round(10 * 2.6 * 1.25) = 32.5 -> 33
})

test('Again resets the chain: due today, reps 0, lapses +1, ease drops', () => {
  const c = card({ reps: 3, intervalDays: 10, ease: 2.5, lapses: 1 })
  const after = reviewCard(c, 'again', TODAY)
  assert.equal(after.intervalDays, 0)
  assert.equal(after.dueDate, TODAY)
  assert.equal(after.reps, 0)
  assert.equal(after.lapses, 2)
  assert.equal(after.ease, 2.18)
  assert.notEqual(after.lastReviewedAt, null)
})

test('reviewCard is pure - the input card object is never mutated', () => {
  const c = card()
  const before = JSON.stringify(c)
  reviewCard(c, 'good', TODAY)
  assert.equal(JSON.stringify(c), before)
})

test('isDue includes today and the past, excludes the future', () => {
  assert.equal(isDue(card({ dueDate: TODAY }), TODAY), true)
  assert.equal(isDue(card({ dueDate: '2026-12-08' }), TODAY), true)
  assert.equal(isDue(card({ dueDate: '2026-12-10' }), TODAY), false)
})

test('sortDueFirst: most overdue first, then most lapsed', () => {
  const cards = [
    card({ id: 'a', dueDate: '2026-12-09', lapses: 0 }),
    card({ id: 'b', dueDate: '2026-12-07', lapses: 1 }),
    card({ id: 'c', dueDate: '2026-12-08', lapses: 3 }),
  ]
  const order = sortDueFirst(cards).map((c) => c.id)
  assert.deepEqual(order, ['b', 'c', 'a'])
})

test('a card is mastered once its interval reaches 21 days', () => {
  assert.equal(isMastered(card({ intervalDays: 20 })), false)
  assert.equal(isMastered(card({ intervalDays: 21 })), true)
})
