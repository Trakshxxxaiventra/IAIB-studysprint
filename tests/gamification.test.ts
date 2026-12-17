// Gamification (Pro tier): XP, the level ladder and the badge catalog.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { computeXp, levelFor, LEVELS } from '../src/lib/gamification.ts'
import { computeBadges } from '../src/lib/badges.ts'
import { computeDashboard } from '../src/lib/engine.ts'
import { buildDemoData } from '../src/lib/demo.ts'
import type { CardReview, Flashcard, SessionRecord } from '../src/lib/types.ts'

const TODAY = '2026-12-09'

function rec(overrides: Partial<SessionRecord> = {}): SessionRecord {
  return {
    id: 'r' + Math.random(),
    date: TODAY,
    subject: 'Maths',
    minutes: 30,
    confidence: 3,
    createdAt: new Date(`${TODAY}T14:00`).toISOString(),
    updatedAt: new Date(`${TODAY}T14:00`).toISOString(),
    ...overrides,
  }
}

function review(overrides: Partial<CardReview> = {}): CardReview {
  return {
    id: 'v' + Math.random(),
    cardId: 'c1',
    subject: 'Maths',
    rating: 'good',
    date: TODAY,
    createdAt: new Date(`${TODAY}T14:00`).toISOString(),
    ...overrides,
  }
}

function card(overrides: Partial<Flashcard> = {}): Flashcard {
  return {
    id: 'c' + Math.random(),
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

function dashboard(records: SessionRecord[]) {
  return computeDashboard(records, { weeklyGoalHours: 5, examDate: null }, TODAY)
}

test('XP: 1 per 5 minutes studied, rounded down once over the total', () => {
  assert.equal(computeXp([rec({ minutes: 25 })], []), 5)
  assert.equal(computeXp([rec({ minutes: 25 }), rec({ minutes: 35 })], []), 12) // 60 min -> 12
  assert.equal(computeXp([rec({ minutes: 4 })], []), 0)
})

test('XP: 2 per hard/good/easy review, 1 per again', () => {
  const reviews = [
    review({ rating: 'good' }),
    review({ rating: 'hard' }),
    review({ rating: 'easy' }),
    review({ rating: 'again' }),
  ]
  assert.equal(computeXp([], reviews), 7)
})

test('demo-data XP is exactly 99: one short of Level 2 (a cute demo touch)', () => {
  const demo = buildDemoData(TODAY)
  assert.equal(computeXp(demo.records, demo.reviews), 99)
})

test('levelFor walks the ladder and caps at Level 10', () => {
  assert.equal(levelFor(0).level, 1)
  assert.equal(levelFor(0).name, 'Freshman')
  assert.equal(levelFor(99).level, 1)
  assert.equal(levelFor(99).xpToNext, 1)
  assert.equal(levelFor(100).level, 2)
  assert.equal(levelFor(100).name, 'Notebook')
  assert.equal(levelFor(5000).level, 10)
  assert.equal(levelFor(5000).name, 'Valedictorian')
  assert.equal(levelFor(99999).xpToNext, null)
  assert.equal(levelFor(99999).progressPercent, 100)
})

test('level progress percent is measured within the current level only', () => {
  // Level 2 spans 100 -> 250 (150 wide): 175 XP is halfway.
  const info = levelFor(175)
  assert.equal(info.level, 2)
  assert.equal(info.xpIntoLevel, 75)
  assert.equal(info.progressPercent, 50)
})

test('levels are 1-indexed and strictly increasing', () => {
  assert.equal(LEVELS[0].level, 1)
  assert.equal(LEVELS[0].threshold, 0)
  for (let i = 1; i < LEVELS.length; i++) {
    assert.ok(LEVELS[i].threshold > LEVELS[i - 1].threshold)
    assert.equal(LEVELS[i].level, LEVELS[i - 1].level + 1)
  }
})

test('badges: first session, marathon, early bird, night owl', () => {
  const records = [
    rec({ minutes: 130 }),
    rec({ createdAt: new Date(`${TODAY}T07:30`).toISOString(), date: '2026-12-08' }),
    rec({ createdAt: new Date(`${TODAY}T22:30`).toISOString(), date: '2026-12-07' }),
  ]
  const badges = computeBadges(records, [], dashboard(records), [])
  const byId = new Map(badges.map((b) => [b.id, b]))
  assert.equal(byId.get('first-session')?.earned, true)
  assert.equal(byId.get('marathon')?.earned, true)
  assert.equal(byId.get('early-bird')?.earned, true)
  assert.equal(byId.get('night-owl')?.earned, true)
  assert.equal(byId.get('card-shark')?.earned, false)
})

test('badges: card milestones use the flashcard list itself', () => {
  const tenCards = Array.from({ length: 10 }, (_, i) => card({ id: 'c' + i }))
  const badges = computeBadges([], [], dashboard([]), tenCards)
  const byId = new Map(badges.map((b) => [b.id, b]))
  assert.equal(byId.get('deck-builder')?.earned, true)
  assert.equal(byId.get('mastered-card')?.earned, false)

  const mastered = computeBadges([], [], dashboard([]), [card({ intervalDays: 21 })])
  assert.equal(
    mastered.find((b) => b.id === 'mastered-card')?.earned,
    true
  )
})

test('badges: review milestones read the review log', () => {
  const hundred = Array.from({ length: 100 }, (_, i) => review({ id: 'v' + i }))
  const badges = computeBadges([], hundred, dashboard([]), [])
  assert.equal(badges.find((b) => b.id === 'review-master')?.earned, true)
  assert.equal(badges.find((b) => b.id === 'card-shark')?.earned, true)
})

test('badges: goal crusher follows the weekly target', () => {
  // 300 minutes = 5h = the goal.
  const records = [rec({ minutes: 300 })]
  const badges = computeBadges(records, [], dashboard(records), [])
  assert.equal(badges.find((b) => b.id === 'goal-crusher')?.earned, true)
})

test('the badge catalog is the documented 17, with unique ids', () => {
  const badges = computeBadges([], [], dashboard([]), [])
  assert.equal(badges.length, 17)
  assert.equal(new Set(badges.map((b) => b.id)).size, 17)
  for (const b of badges) {
    assert.ok(b.name.length > 0)
    assert.ok(b.description.length > 0)
  }
})
