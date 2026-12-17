// Daily-quest rule tests (Pro tier). Quests are derived purely from records
// and reviews - these tests pin the derivation, including the timer-source rule.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  allQuestsDone,
  computeQuests,
  FOCUS_BLOCKS_TARGET,
  LOG_TIME_TARGET_MINUTES,
  minutesToday,
  REVIEW_CARDS_TARGET,
} from '../src/lib/quests.ts'
import type { CardReview, SessionRecord } from '../src/lib/types.ts'

const TODAY = '2026-01-10'

function record(overrides: Partial<SessionRecord>): SessionRecord {
  return {
    id: overrides.id ?? crypto.randomUUID(),
    date: overrides.date ?? TODAY,
    subject: overrides.subject ?? 'Maths',
    minutes: overrides.minutes ?? 25,
    confidence: overrides.confidence ?? 3,
    createdAt: overrides.createdAt ?? '2026-01-10T10:00:00.000Z',
    updatedAt: overrides.updatedAt ?? '2026-01-10T10:00:00.000Z',
    ...(overrides.source !== undefined ? { source: overrides.source } : {}),
  }
}

function review(date: string): CardReview {
  return {
    id: crypto.randomUUID(),
    cardId: crypto.randomUUID(),
    subject: 'Science',
    rating: 'good',
    date,
    createdAt: '2026-01-10T10:00:00.000Z',
  }
}

test('empty data: nothing done, nothing negative', () => {
  const quests = computeQuests([], [], TODAY)
  assert.equal(quests.length, 3)
  assert.ok(quests.every((q) => q.progress === 0 && !q.done))
})

test('minutes from today count, other days do not', () => {
  const quests = computeQuests(
    [record({ minutes: 20 }), record({ minutes: 15, date: '2026-01-09', source: 'timer' })],
    [],
    TODAY
  )
  const time = quests.find((q) => q.id === 'log-time')
  assert.ok(time)
  assert.equal(time.progress, 20)
  assert.equal(time.done, false)
  assert.equal(time.progressLabel, '20 of 30 minutes')
})

test('hitting the minutes target flips the quest done', () => {
  const quests = computeQuests(
    [record({ minutes: 30, source: 'timer' })],
    [],
    TODAY
  )
  const time = quests.find((q) => q.id === 'log-time')
  assert.ok(time?.done)
  assert.equal(time.progressLabel, `30 of ${LOG_TIME_TARGET_MINUTES} minutes`)
})

test('reviews count only when dated today', () => {
  const reviews = [review(TODAY), review(TODAY), review('2026-01-08')]
  const quests = computeQuests([], reviews, TODAY)
  const cards = quests.find((q) => q.id === 'review-cards')
  assert.ok(cards)
  assert.equal(cards.progress, 2)
  assert.equal(cards.done, false)
  assert.equal(cards.progressLabel, `2 of ${REVIEW_CARDS_TARGET} cards`)
})

test('focus blocks: only timer-sourced sessions count', () => {
  const quests = computeQuests(
    [
      record({ minutes: 25, source: 'timer' }),
      record({ minutes: 40, source: 'manual' }),
      record({ minutes: 25, source: 'timer' }),
    ],
    [],
    TODAY
  )
  const blocks = quests.find((q) => q.id === 'focus-blocks')
  assert.ok(blocks)
  assert.equal(blocks.progress, 2)
  assert.ok(blocks.done)
  // Manual minutes still feed the log-time quest, not the block quest.
  const time = quests.find((q) => q.id === 'log-time')
  assert.equal(time?.progress, 90)
})

test('records without a source never count as focus blocks', () => {
  const quests = computeQuests([record({ minutes: 25 })], [], TODAY)
  const blocks = quests.find((q) => q.id === 'focus-blocks')
  assert.equal(blocks?.progress, 0)
})

test('perfect day: all three done flips the flag', () => {
  const records = [record({ minutes: 30, source: 'timer' }), record({ minutes: 30, source: 'timer' })]
  const reviews = Array.from({ length: REVIEW_CARDS_TARGET }, () => review(TODAY))
  const quests = computeQuests(records, reviews, TODAY)
  assert.ok(allQuestsDone(quests))
})

test('not perfect with any quest outstanding', () => {
  const quests = computeQuests(
    [record({ minutes: 30, source: 'timer' })],
    [review(TODAY)],
    TODAY
  )
  assert.equal(allQuestsDone(quests), false)
})

test('minutesToday sums only today, and the footer uses it', () => {
  const records = [
    record({ minutes: 25 }),
    record({ minutes: 5, source: 'timer' }),
    record({ minutes: 99, date: '2026-01-09' }),
  ]
  assert.equal(minutesToday(records, TODAY), 30)
})

test('targets are the documented values', () => {
  assert.equal(LOG_TIME_TARGET_MINUTES, 30)
  assert.equal(REVIEW_CARDS_TARGET, 10)
  assert.equal(FOCUS_BLOCKS_TARGET, 2)
})
