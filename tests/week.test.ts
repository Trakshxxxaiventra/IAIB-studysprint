// Unit tests for the rolling-week helper (blueprint Section 4.4): the window
// is [today - 6, today], computed in local time, with boundary cases.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  addDays,
  diffDays,
  isRealCalendarDate,
  isInRollingWeek,
  rollingWeekStart,
  toLocalDateStr,
} from '../src/lib/week.ts'

test('toLocalDateStr formats with zero padding, local time', () => {
  assert.equal(toLocalDateStr(new Date(2026, 11, 9)), '2026-12-09')
  assert.equal(toLocalDateStr(new Date(2027, 0, 3)), '2027-01-03')
})

test('window: today is inside, today-6 inside, today-7 outside', () => {
  const today = '2026-12-09'
  assert.equal(isInRollingWeek(today, today), true)
  assert.equal(isInRollingWeek(addDays(today, -6), today), true)
  assert.equal(isInRollingWeek(addDays(today, -7), today), false)
  // The boundary "session at 23:59 today" is the today string itself.
  assert.equal(isInRollingWeek('2026-12-09', '2026-12-09'), true)
})

test('window never includes the future even if a future date sneaks in', () => {
  const today = '2026-12-09'
  assert.equal(isInRollingWeek(addDays(today, 1), today), false)
})

test('addDays crosses month and year boundaries', () => {
  assert.equal(addDays('2026-12-31', 1), '2027-01-01')
  assert.equal(addDays('2027-01-01', -1), '2026-12-31')
  assert.equal(addDays('2026-03-01', -1), '2026-02-28')
  assert.equal(addDays('2028-03-01', -1), '2028-02-29') // leap year
})

test('diffDays counts whole days across a DST-free range', () => {
  assert.equal(diffDays('2026-12-06', '2026-12-09'), 3)
  assert.equal(diffDays('2026-12-09', '2026-12-06'), -3)
  assert.equal(diffDays('2026-12-31', '2027-01-01'), 1)
})

test('rollingWeekStart is today minus 6', () => {
  assert.equal(rollingWeekStart('2026-12-09'), '2026-12-03')
  assert.equal(rollingWeekStart('2027-03-01'), '2027-02-23')
})

test('isRealCalendarDate rejects impossible dates', () => {
  assert.equal(isRealCalendarDate('2026-02-28'), true)
  assert.equal(isRealCalendarDate('2028-02-29'), true) // leap
  assert.equal(isRealCalendarDate('2026-02-29'), false) // not a leap year
  assert.equal(isRealCalendarDate('2026-02-31'), false) // 31 February
  assert.equal(isRealCalendarDate('2027-13-40'), false)
  assert.equal(isRealCalendarDate('2026-02-30'), false)
  assert.equal(isRealCalendarDate('2026-00-10'), false)
  assert.equal(isRealCalendarDate('2026-12-00'), false)
  assert.equal(isRealCalendarDate('2026-12-9'), false) // not zero-padded
  assert.equal(isRealCalendarDate('2026/12/09'), false)
  assert.equal(isRealCalendarDate(''), false)
})
