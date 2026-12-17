// Backup-code and coach-rule tests.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  generateBackupCode,
  isValidBackupCode,
  normalizeBackupCode,
} from '../src/lib/backup-code.ts'
import { coachSuggestions, type CoachSummary } from '../src/lib/coach.ts'

test('backup codes: 6 characters from the unambiguous alphabet', () => {
  for (let i = 0; i < 200; i++) {
    const code = generateBackupCode()
    assert.equal(code.length, 6)
    assert.match(code, /^[2-9A-HJ-NP-Z]{6}$/)
  }
})

test('backup codes: 0/O and 1/I never appear', () => {
  for (let i = 0; i < 300; i++) {
    const code = generateBackupCode()
    assert.equal(code.includes('0'), false)
    assert.equal(code.includes('O'), false)
    assert.equal(code.includes('1'), false)
    assert.equal(code.includes('I'), false)
  }
})

test('backup code validation and normalization', () => {
  assert.equal(isValidBackupCode('K7M2QX'), true)
  assert.equal(isValidBackupCode('k7m2qx'), true)
  assert.equal(isValidBackupCode('K7M2Q'), false)
  assert.equal(isValidBackupCode('K7M2QXX'), false)
  assert.equal(isValidBackupCode('K7M2Q0'), false) // no zero
  assert.equal(isValidBackupCode('K7M2QI'), false) // no I
  assert.equal(isValidBackupCode(42), false)
  assert.equal(normalizeBackupCode(' k7m2qx '), 'K7M2QX')
})

function summary(overrides: Partial<CoachSummary> = {}): CoachSummary {
  return {
    weakestSubject: { subject: 'Science', confidence: 2 },
    neglectList: [{ subject: 'Science', days: 3 }],
    remainingMinutes: 420,
    goalReached: false,
    daysToExam: null,
    goalHours: 10,
    ...overrides,
  }
}

test('coach R1: weakest subject suggestion', () => {
  const s = coachSuggestions(summary())
  assert.ok(s.some((x) => x.rule === 'R1' && x.text === 'Science confidence is 2 - plan 30 minutes of Science tonight.'))
})

test('coach R2: neglect suggestion', () => {
  const s = coachSuggestions(summary())
  assert.ok(s.some((x) => x.rule === 'R2' && x.text === "Science hasn't been revised for 3 days - schedule a short revision session."))
})

test('coach R3: daily pacing without an exam date', () => {
  const s = coachSuggestions(summary())
  assert.ok(s.some((x) => x.rule === 'R3' && x.text === "You're 7 hours short of this week's target - about 1 hour a day keeps you on target."))
})

test('coach R3: paces to the exam date when one is set', () => {
  const s = coachSuggestions(summary({ daysToExam: 10 }))
  assert.ok(s.some((x) => x.rule === 'R3' && x.text === "You're 7 hours short with 10 days to your exam - about 42m a day keeps you on target."))
})

test('coach R4: suggests raising the goal when reached', () => {
  const s = coachSuggestions(summary({ goalReached: true, remainingMinutes: 0 }))
  assert.ok(s.some((x) => x.rule === 'R4' && x.text === 'Target reached - consider raising your goal.'))
  // No R3 when the goal is reached.
  assert.equal(s.some((x) => x.rule === 'R3'), false)
})

test('coach: nothing to say when everything is fine and nothing is neglected', () => {
  const s = coachSuggestions(
    summary({ goalReached: true, remainingMinutes: 0, neglectList: [], weakestSubject: null })
  )
  assert.deepEqual(s.map((x) => x.rule), ['R4'])
})
