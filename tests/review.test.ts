// Weekly-review tests (Wave 3). buildRuleReview is the offline fallback the
// card runs whenever the AI route cannot be reached, and normalizeReview
// guards everything that reaches localStorage - both pure, so they are
// testable in node without a browser (the localStorage wrappers are not).

import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  buildRuleReview,
  normalizeReview,
  type ReviewSignals,
} from '../src/lib/review.ts'
import type { CoachSummary } from '../src/lib/coach.ts'

const SUMMARY: CoachSummary = {
  weakestSubject: null,
  neglectList: [],
  remainingMinutes: 0,
  goalReached: false,
  daysToExam: null,
  goalHours: 10,
}

function makeSignals(
  overrides: Partial<ReviewSignals> = {},
  summaryOverrides: Partial<CoachSummary> = {}
): ReviewSignals {
  return {
    summary: { ...SUMMARY, ...summaryOverrides },
    thisWeekMinutes: 320,
    lastWeekMinutes: 180,
    daysStudiedThisWeek: 4,
    bestDayDate: '2026-01-10',
    bestDayMinutes: 120,
    topSubjectName: 'Science',
    topSubjectMinutes: 200,
    ...overrides,
  }
}

/** Count sentence-ending periods: buildRuleReview promises 3-6 sentences. */
function sentenceCount(text: string): number {
  return (text.match(/\./g) ?? []).length
}

/** Every review ends with exactly ONE suggestion for next week. */
function suggestionCount(text: string): number {
  return text.split('Next week,').length - 1
}

test('a normal week names the total, the rise, the best day and the top subject', () => {
  const text = buildRuleReview(makeSignals())
  assert.ok(text.includes('5h 20m'))
  assert.ok(text.includes('up 2h 20m from last week'))
  assert.ok(text.includes('10 Jan'))
  assert.ok(text.includes('Science led the week with 3h 20m'))
  assert.ok(sentenceCount(text) >= 3 && sentenceCount(text) <= 6)
  assert.equal(suggestionCount(text), 1)
})

test('equal weeks read as about the same, never as a rise or a drop', () => {
  const text = buildRuleReview(makeSignals({ thisWeekMinutes: 300, lastWeekMinutes: 300 }))
  assert.ok(text.includes('about the same as last week'))
  assert.ok(!text.includes('up '))
  assert.ok(!text.includes('down '))
})

test('a quieter week names the drop honestly', () => {
  const text = buildRuleReview(makeSignals({ thisWeekMinutes: 150, lastWeekMinutes: 300 }))
  assert.ok(text.includes('2h 30m'))
  assert.ok(text.includes('down 2h 30m from last week'))
})

test('a week after an empty one reads as a fresh start', () => {
  const text = buildRuleReview(makeSignals({ lastWeekMinutes: 0 }))
  assert.ok(text.includes('last week had nothing logged'))
  assert.ok(text.includes('5h 20m'))
})

test('a zero week stays gentle, mentions neglect and still gives one small step', () => {
  const text = buildRuleReview(
    makeSignals(
      {
        thisWeekMinutes: 0,
        lastWeekMinutes: 120,
        bestDayDate: null,
        bestDayMinutes: null,
        topSubjectName: null,
        topSubjectMinutes: 0,
      },
      { neglectList: [{ subject: 'History', days: 6 }] }
    )
  )
  assert.ok(text.includes('Nothing was logged'))
  assert.ok(text.includes('History'))
  assert.ok(text.includes('6 days without a session'))
  assert.ok(text.includes('Next week,'))
  assert.equal(suggestionCount(text), 1)
})

test('the weakest subject wins over the neglect list', () => {
  const text = buildRuleReview(
    makeSignals(
      {},
      {
        weakestSubject: { subject: 'Maths', confidence: 2 },
        neglectList: [{ subject: 'History', days: 5 }],
      }
    )
  )
  assert.ok(text.includes('Maths'))
  assert.ok(text.includes('2 out of 5'))
  assert.ok(!text.includes('History'))
})

test('no weakness or neglect line appears when there is none', () => {
  const text = buildRuleReview(makeSignals())
  assert.ok(!text.includes('weakest'))
  assert.ok(!text.includes('confidence'))
  assert.ok(!text.includes('days without'))
})

test('goal pacing names the exact gap and the goal', () => {
  const text = buildRuleReview(makeSignals({}, { remainingMinutes: 90 }))
  assert.ok(text.includes('1h 30m short of your 10 hour weekly goal'))
})

test('a reached goal earns clear praise', () => {
  const text = buildRuleReview(makeSignals({}, { goalReached: true }))
  assert.ok(text.includes('reached your 10 hour weekly goal'))
  assert.ok(text.includes('genuinely strong week'))
})

test('a streak of two or more days is mentioned, one day is not', () => {
  const text = buildRuleReview(makeSignals({}, { streakDays: 3 }))
  assert.ok(text.includes('3-day study streak'))
  const quiet = buildRuleReview(makeSignals({}, { streakDays: 1 }))
  assert.ok(!quiet.includes('streak'))
})

test('normalizeReview keeps a valid entry intact', () => {
  const review = normalizeReview({
    createdAt: '2026-01-10T09:00:00.000Z',
    text: 'You studied 5h 20m this week.',
    source: 'ai',
  })
  assert.ok(review)
  assert.equal(review.createdAt, '2026-01-10T09:00:00.000Z')
  assert.equal(review.text, 'You studied 5h 20m this week.')
  assert.equal(review.source, 'ai')
})

test('corrupt entries are dropped: junk shapes and empty text', () => {
  assert.equal(normalizeReview('nonsense'), null)
  assert.equal(normalizeReview(null), null)
  assert.equal(normalizeReview({ createdAt: '2026-01-10T09:00:00.000Z', text: '   ', source: 'ai' }), null)
  assert.equal(normalizeReview({ createdAt: '2026-01-10T09:00:00.000Z' }), null)
})

test('an unknown or missing source is honestly relabeled as rules', () => {
  const review = normalizeReview({
    createdAt: '2026-01-10T09:00:00.000Z',
    text: 'Hello.',
    source: 'guess',
  })
  assert.ok(review)
  assert.equal(review.source, 'rules')
})

test('overlong text is clamped to 1200 characters', () => {
  const review = normalizeReview({
    createdAt: '2026-01-10T09:00:00.000Z',
    text: 'a'.repeat(5000),
    source: 'ai',
  })
  assert.ok(review)
  assert.equal(review.text.length, 1200)
})

test('a missing, empty or non-string createdAt makes the entry invalid', () => {
  assert.equal(normalizeReview({ text: 'Hello.', source: 'ai' }), null)
  assert.equal(normalizeReview({ createdAt: 123, text: 'Hello.', source: 'ai' }), null)
  assert.equal(normalizeReview({ createdAt: '', text: 'Hello.', source: 'ai' }), null)
})
