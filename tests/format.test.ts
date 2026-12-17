// Formatting rule tests (blueprint Section 7.3).

import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  formatHours,
  formatMinutes,
  formatProgressLabel,
} from '../src/lib/format.ts'

test('whole numbers read "7 hours", singular "1 hour"', () => {
  assert.equal(formatMinutes(60), '1 hour')
  assert.equal(formatMinutes(180), '3 hours')
  assert.equal(formatHours(7), '7 hours')
  assert.equal(formatHours(1), '1 hour')
})

test('fractions read "3h 45m"', () => {
  assert.equal(formatMinutes(225), '3h 45m')
  assert.equal(formatHours(6.75), '6h 45m')
  assert.equal(formatHours(0.75), '45m')
})

test('under an hour reads "45m"', () => {
  assert.equal(formatMinutes(45), '45m')
  assert.equal(formatMinutes(1), '1m')
})

test('the progress label reads "3 of 10 hours" / "3h 45m of 10 hours"', () => {
  assert.equal(formatProgressLabel(180, 10), '3 of 10 hours')
  assert.equal(formatProgressLabel(225, 10), '3h 45m of 10 hours')
  assert.equal(formatProgressLabel(45, 10), '45m of 10 hours')
  assert.equal(formatProgressLabel(600, 10), '10 of 10 hours')
  assert.equal(formatProgressLabel(0, 10), '0 of 10 hours')
})

test('gap amounts through the same rule', () => {
  // 10 h goal, 3 h logged -> exactly the problem statement's 7 hours.
  assert.equal(formatHours(10 - 3), '7 hours')
  assert.equal(formatHours(10 - 3.25), '6h 45m')
})
