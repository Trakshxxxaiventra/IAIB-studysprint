// Daily-reminder rule tests (Wave 3). reminderDue and buildReminderMessage
// are pure: every case pins with fixed, locally-constructed Dates so the
// local-date logic runs identically on every machine.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { toLocalDateStr } from '../src/lib/week.ts'
import {
  buildReminderMessage,
  loadReminderState,
  parseReminderTime,
  reminderDue,
  remindersSupported,
  saveReminderDate,
  type ReminderSummary,
} from '../src/lib/reminders.ts'

test('parseReminderTime splits validated HH:MM strings', () => {
  assert.deepEqual(parseReminderTime('00:00'), { hours: 0, minutes: 0 })
  assert.deepEqual(parseReminderTime('23:59'), { hours: 23, minutes: 59 })
  assert.deepEqual(parseReminderTime('19:05'), { hours: 19, minutes: 5 })
})

test('reminderDue: false before the chosen time, true at and after it', () => {
  const before = new Date(2026, 11, 11, 18, 59, 0)
  const at = new Date(2026, 11, 11, 19, 0, 0)
  const after = new Date(2026, 11, 11, 23, 30, 0)
  assert.equal(reminderDue(true, '19:00', null, before), false)
  assert.equal(reminderDue(true, '19:00', null, at), true)
  assert.equal(reminderDue(true, '19:00', null, after), true)
})

test('reminderDue: minute boundaries are exact', () => {
  assert.equal(reminderDue(true, '09:30', null, new Date(2026, 11, 11, 9, 29, 0)), false)
  assert.equal(reminderDue(true, '09:30', null, new Date(2026, 11, 11, 9, 30, 0)), true)
})

test('reminderDue: already fired today -> never twice on the same local day', () => {
  const firedAt = new Date(2026, 11, 11, 12, 0, 0)
  const now = new Date(2026, 11, 11, 21, 0, 0)
  // The stored marker is the local date of the firing moment - exactly what
  // the service persists via toLocalDateStr.
  const lastDate = toLocalDateStr(firedAt)
  assert.equal(lastDate, '2026-12-11')
  assert.equal(reminderDue(true, '19:00', lastDate, now), false)
})

test('reminderDue: disabled never fires, even after the time', () => {
  const now = new Date(2026, 11, 11, 21, 0, 0)
  assert.equal(reminderDue(false, '19:00', null, now), false)
})

test('reminderDue: yesterday fired + today after the time -> due again', () => {
  const now = new Date(2026, 11, 11, 19, 0, 0)
  const lastDate = toLocalDateStr(new Date(2026, 11, 10, 19, 0, 0))
  assert.equal(lastDate, '2026-12-10')
  assert.equal(reminderDue(true, '19:00', lastDate, now), true)
})

function summary(overrides: Partial<ReminderSummary> = {}): ReminderSummary {
  return {
    remainingMinutes: 0,
    goalReached: true,
    goalHours: 10,
    weakestSubject: null,
    neglectList: [],
    streakDays: 0,
    ...overrides,
  }
}

test('goal reached with a streak: congratulate and nudge the streak', () => {
  assert.equal(
    buildReminderMessage(summary({ goalReached: true, streakDays: 4 })),
    'Weekly goal reached - great pace. A short review session keeps your 4-day streak alive.'
  )
})

test('goal reached without a streak drops the streak clause', () => {
  assert.equal(buildReminderMessage(summary({ goalReached: true, streakDays: 1 })), 'Weekly goal reached - great pace.')
  assert.equal(buildReminderMessage(summary({ goalReached: true, streakDays: 0 })), 'Weekly goal reached - great pace.')
})

test('gap: neglect prefix, real amount and the neglected subject all appear', () => {
  const message = buildReminderMessage(
    summary({
      goalReached: false,
      remainingMinutes: 270,
      weakestSubject: { subject: 'Maths', confidence: 2 },
      neglectList: [{ subject: 'Science', days: 5 }],
      streakDays: 3,
    })
  )
  assert.equal(
    message,
    "Science hasn't been studied for 5 days. You're 4h 30m short of this week's goal - " +
      '30 minutes of Science tonight would close some of the gap.'
  )
})

test('gap without neglect falls back to the weakest subject', () => {
  const message = buildReminderMessage(
    summary({
      goalReached: false,
      remainingMinutes: 60,
      weakestSubject: { subject: 'Maths', confidence: 2 },
      neglectList: [],
    })
  )
  assert.equal(
    message,
    "You're 1 hour short of this week's goal - 30 minutes of Maths tonight would close some of the gap."
  )
})

test('gap with neither neglect nor weakest stays generic', () => {
  const message = buildReminderMessage(summary({ goalReached: false, remainingMinutes: 45 }))
  assert.equal(
    message,
    "You're 45m short of this week's goal - 30 minutes of your weakest subject tonight would close some of the gap."
  )
})

test('a neglect entry below 2 days names the subject but skips the prefix sentence', () => {
  const message = buildReminderMessage(
    summary({ goalReached: false, remainingMinutes: 30, neglectList: [{ subject: 'Art', days: 1 }] })
  )
  assert.equal(
    message,
    "You're 30m short of this week's goal - 30 minutes of Art tonight would close some of the gap."
  )
})

test('remindersSupported is false outside a browser', () => {
  assert.equal(remindersSupported(), false)
})

test('storage wrappers are safe outside a browser', () => {
  // node has no window: reads report "never fired" and writes are no-ops.
  assert.deepEqual(loadReminderState(), { lastDate: null })
  assert.equal(saveReminderDate('2026-12-11'), undefined)
})
