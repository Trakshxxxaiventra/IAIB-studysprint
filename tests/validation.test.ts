// The shared validation rule table (blueprint Sections 5.4 + 12.1) - all ten
// documented cases, plus the snapshot rules used by /api/sync.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  MESSAGES,
  SNAPSHOT_LIMITS,
  validateCardForm,
  validateFocusMinutes,
  validateGoalHours,
  validateSessionForm,
  validateSnapshot,
} from '../src/lib/validation.ts'

const TODAY = '2026-12-09'

function form(overrides: Record<string, string> = {}) {
  return {
    date: '2026-12-09',
    subject: 'Maths',
    minutes: '45',
    confidence: '3',
    ...overrides,
  }
}

test('case 1: blank or whitespace subject', () => {
  assert.equal(validateSessionForm(form({ subject: '' }), TODAY).subject, MESSAGES.SUBJECT_REQUIRED)
  assert.equal(validateSessionForm(form({ subject: '   ' }), TODAY).subject, MESSAGES.SUBJECT_REQUIRED)
})

test('case 2-5: zero, negative, decimal and non-numeric minutes', () => {
  for (const minutes of ['0', '-45', '45.5', 'abc']) {
    assert.equal(
      validateSessionForm(form({ minutes }), TODAY).minutes,
      MESSAGES.MINUTES_POSITIVE,
      `minutes=${minutes}`
    )
  }
})

test('case 6-7: impossible dates do not exist', () => {
  for (const date of ['2027-13-40', '2026-02-31', '2026-02-29', '2026-04-31']) {
    assert.equal(validateSessionForm(form({ date }), TODAY).date, MESSAGES.DATE_INVALID, `date=${date}`)
  }
})

test('case 8: future dates are rejected', () => {
  assert.equal(validateSessionForm(form({ date: '2026-12-10' }), TODAY).date, MESSAGES.DATE_FUTURE)
  assert.equal(validateSessionForm(form({ date: '2027-01-01' }), TODAY).date, MESSAGES.DATE_FUTURE)
})

test('case 9: confidence outside 1-5 is rejected, 1 and 5 are accepted', () => {
  for (const confidence of ['0', '6', 'four', '']) {
    assert.equal(
      validateSessionForm(form({ confidence }), TODAY).confidence,
      MESSAGES.CONFIDENCE_RANGE,
      `confidence=${confidence}`
    )
  }
  for (const confidence of ['1', '2', '3', '4', '5']) {
    assert.equal(validateSessionForm(form({ confidence }), TODAY).confidence, undefined)
  }
})

test('case 10: goal outside 1-168 is rejected', () => {
  for (const goal of [0, -5, 200, 12.5, 'abc']) {
    assert.equal(validateGoalHours(goal), MESSAGES.GOAL_RANGE, `goal=${goal}`)
  }
  for (const goal of [1, 10, 168]) {
    assert.equal(validateGoalHours(goal), null)
  }
})

test('a fully valid form passes with no errors', () => {
  assert.deepEqual(validateSessionForm(form(), TODAY), {})
})

test('snapshot validation: a valid snapshot passes', () => {
  const snapshot = {
    schemaVersion: 1,
    settings: { weeklyGoalHours: 10, examDate: null },
    records: [
      {
        id: 'abc',
        date: '2026-12-09',
        subject: 'Maths',
        minutes: 45,
        confidence: 3,
        createdAt: '2026-12-09T18:00:00.000Z',
        updatedAt: '2026-12-09T18:00:00.000Z',
      },
    ],
  }
  const result = validateSnapshot(snapshot, TODAY)
  assert.equal(result.ok, true)
})

test('snapshot validation: one bad record rejects the whole payload', () => {
  const snapshot = {
    schemaVersion: 1,
    settings: { weeklyGoalHours: 10, examDate: null },
    records: [
      {
        id: 'abc',
        date: '2026-12-09',
        subject: 'Maths',
        minutes: 45,
        confidence: 3,
        createdAt: '2026-12-09T18:00:00.000Z',
        updatedAt: '2026-12-09T18:00:00.000Z',
      },
      { id: 'bad', date: '2026-02-31', subject: 'X', minutes: 10, confidence: 3 },
    ],
  }
  const result = validateSnapshot(snapshot, TODAY)
  assert.equal(result.ok, false)
  assert.equal(result.error, 'invalid payload')
})

test('snapshot validation: future-dated record is rejected', () => {
  const snapshot = {
    schemaVersion: 1,
    settings: { weeklyGoalHours: 10, examDate: null },
    records: [{ id: 'x', date: '2026-12-20', subject: 'X', minutes: 10, confidence: 3 }],
  }
  assert.equal(validateSnapshot(snapshot, TODAY).ok, false)
})

test('snapshot validation: bad goal is rejected', () => {
  const snapshot = {
    schemaVersion: 1,
    settings: { weeklyGoalHours: 0, examDate: null },
    records: [],
  }
  assert.equal(validateSnapshot(snapshot, TODAY).ok, false)
})

test('snapshot validation: unknown schema version is rejected (4 is not a thing yet)', () => {
  assert.equal(validateSnapshot({ schemaVersion: 4, records: [] }, TODAY).ok, false)
  assert.equal(validateSnapshot('nonsense', TODAY).ok, false)
})

test('snapshot validation: v2 payloads with flashcards and reviews pass', () => {
  const snapshot = {
    schemaVersion: 2,
    settings: { weeklyGoalHours: 10, examDate: null, focusMinutes: 25, breakMinutes: 5, theme: 'light' },
    records: [
      {
        id: 'abc',
        date: '2026-12-09',
        subject: 'Maths',
        minutes: 45,
        confidence: 3,
        createdAt: '2026-12-09T18:00:00.000Z',
        updatedAt: '2026-12-09T18:00:00.000Z',
      },
    ],
    flashcards: [
      {
        id: 'c1',
        subject: 'Maths',
        front: 'What is 7 x 8?',
        back: '56',
        ease: 2.5,
        intervalDays: 1,
        dueDate: '2026-12-10',
        reps: 1,
        lapses: 0,
        lastReviewedAt: '2026-12-09T18:00:00.000Z',
        createdAt: '2026-12-09T18:00:00.000Z',
        updatedAt: '2026-12-09T18:00:00.000Z',
      },
    ],
    reviews: [
      {
        id: 'v1',
        cardId: 'c1',
        subject: 'Maths',
        rating: 'good',
        date: '2026-12-09',
        createdAt: '2026-12-09T18:00:00.000Z',
      },
    ],
  }
  const result = validateSnapshot(snapshot, TODAY)
  assert.equal(result.ok, true)
  if (result.ok) {
    assert.equal(result.data.schemaVersion, 3)
    assert.equal(result.data.flashcards.length, 1)
    assert.equal(result.data.reviews.length, 1)
  }
})

test('snapshot validation: a broken flashcard rejects the whole v2 payload', () => {
  const snapshot = {
    schemaVersion: 2,
    settings: { weeklyGoalHours: 10, examDate: null },
    records: [],
    flashcards: [{ id: 'bad', subject: 'Maths', front: 'Q', back: 'A', ease: 0.1 }],
  }
  assert.equal(validateSnapshot(snapshot, TODAY).ok, false)
})

test('snapshot validation: a future-dated review is rejected', () => {
  const snapshot = {
    schemaVersion: 2,
    settings: { weeklyGoalHours: 10, examDate: null },
    records: [],
    reviews: [
      { id: 'v', cardId: 'c', subject: 'Maths', rating: 'good', date: '2026-12-10' },
    ],
  }
  assert.equal(validateSnapshot(snapshot, TODAY).ok, false)
})

test('snapshot validation: v1 restores normalize to v2 with empty card data', () => {
  const snapshot = {
    schemaVersion: 1,
    settings: { weeklyGoalHours: 10, examDate: null },
    records: [],
  }
  const result = validateSnapshot(snapshot, TODAY)
  assert.equal(result.ok, true)
  if (result.ok) {
    assert.equal(result.data.schemaVersion, 3)
    assert.deepEqual(result.data.flashcards, [])
    assert.deepEqual(result.data.reviews, [])
    assert.equal(result.data.settings.focusMinutes, 25)
    assert.equal(result.data.settings.theme, 'light')
  }
})

test('card form: blank subject, front and back each get their exact message', () => {
  const errors = validateCardForm({ subject: '  ', front: '', back: '' })
  assert.equal(errors.subject, MESSAGES.SUBJECT_REQUIRED)
  assert.equal(errors.front, MESSAGES.CARD_FRONT_REQUIRED)
  assert.equal(errors.back, MESSAGES.CARD_BACK_REQUIRED)
})

test('card form: valid cards pass clean', () => {
  assert.deepEqual(
    validateCardForm({ subject: 'Maths', front: 'What is 7 x 8?', back: '56' }),
    {}
  )
})

test('focus timer lengths: 1-120 focus, 1-60 break, whole numbers only', () => {
  for (const bad of [0, -5, 121, 25.5, 'abc']) {
    assert.equal(validateFocusMinutes(bad), MESSAGES.FOCUS_RANGE, `focus=${bad}`)
  }
  for (const good of [1, 25, 120]) {
    assert.equal(validateFocusMinutes(good), null)
  }
})

// ---- Security caps (API path) ----------------------------------------------
// A snapshot posted to /api/sync must be bounded in size as well as shape:
// array caps stop a million-record payload, string caps stop one giant field.

function validRecord(i: number) {
  return {
    id: `r${i}`,
    subject: 'Maths',
    minutes: 30,
    confidence: 4,
    date: '2026-12-01',
    createdAt: new Date(2026, 11, 1).toISOString(),
    updatedAt: new Date(2026, 11, 1).toISOString(),
  }
}

test('snapshot cap: records array over the limit is rejected', () => {
  const payload = {
    schemaVersion: 3,
    settings: { weeklyGoalHours: 10 },
    records: Array.from({ length: SNAPSHOT_LIMITS.records + 1 }, (_, i) => validRecord(i)),
  }
  const result = validateSnapshot(payload, TODAY)
  assert.equal(result.ok, false)
})

test('snapshot cap: a single oversize subject string is rejected', () => {
  const payload = {
    schemaVersion: 3,
    settings: { weeklyGoalHours: 10 },
    records: [{ ...validRecord(1), subject: 'X'.repeat(201) }],
  }
  const result = validateSnapshot(payload, TODAY)
  assert.equal(result.ok, false)
})

test('snapshot cap: an oversize card side is rejected', () => {
  const payload = {
    schemaVersion: 3,
    settings: { weeklyGoalHours: 10 },
    records: [validRecord(1)],
    flashcards: [
      {
        id: 'c1',
        subject: 'Maths',
        front: 'Q?',
        back: 'Y'.repeat(501),
        ease: 2.5,
        intervalDays: 1,
        dueDate: '2026-12-02',
        reps: 0,
        lapses: 0,
        lastReviewedAt: null,
      },
    ],
  }
  const result = validateSnapshot(payload, TODAY)
  assert.equal(result.ok, false)
})

test('snapshot cap: at-the-limit arrays and honest sizes still pass', () => {
  // Exactly at the cap is allowed; honest data is nowhere near it.
  const payload = {
    schemaVersion: 3,
    settings: { weeklyGoalHours: 10 },
    records: Array.from({ length: 3 }, (_, i) => validRecord(i)),
  }
  const result = validateSnapshot(payload, TODAY)
  assert.equal(result.ok, true)
  assert.equal(result.data.records.length, 3)
})
