// Focus timer pure logic (Pro tier): timestamps, pause/resume, restore.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  breakMinutesFor,
  deserialize,
  formatClock,
  nextBreakMode,
  pause,
  progressPercent,
  remainingMs,
  resume,
  restoreSnapshot,
  serialize,
  startBreak,
  startWork,
  totalMs,
  type TimerSnapshot,
} from '../src/lib/timer.ts'

const NOW = 1_700_000_000_000

function snap(overrides: Partial<TimerSnapshot> = {}): TimerSnapshot {
  return {
    mode: 'work',
    endAt: NOW + 25 * 60_000,
    pausedRemainingMs: null,
    subject: 'Maths',
    confidence: 3,
    workMinutes: 25,
    breakMinutes: 5,
    cycles: 0,
    startedAt: NOW,
    ...overrides,
  }
}

test('remainingMs counts down to zero and never goes negative', () => {
  const s = snap()
  assert.equal(remainingMs(s, NOW), 25 * 60_000)
  assert.equal(remainingMs(s, NOW + 10_000), 25 * 60_000 - 10_000)
  assert.equal(remainingMs(s, NOW + 26 * 60_000), 0)
})

test('formatClock renders mm:ss with a padded ceiling', () => {
  assert.equal(formatClock(25 * 60_000), '25:00')
  assert.equal(formatClock(90_000), '01:30')
  assert.equal(formatClock(59_400), '01:00') // just under a minute -> 01:00 (ceil)
  assert.equal(formatClock(0), '00:00')
})

test('progress percent walks 0 -> 100 across the block', () => {
  const s = snap()
  assert.equal(progressPercent(s, NOW), 0)
  assert.equal(progressPercent(s, NOW + 12.5 * 60_000), 50)
  assert.equal(progressPercent(s, NOW + 25 * 60_000), 100)
  assert.equal(progressPercent(s, NOW + 99 * 60_000), 100) // capped
})

test('totalMs reflects the mode: work / break / long break', () => {
  assert.equal(totalMs(snap()), 25 * 60_000)
  assert.equal(totalMs(snap({ mode: 'break' })), 5 * 60_000)
  assert.equal(totalMs(snap({ mode: 'long-break' })), 15 * 60_000)
  assert.equal(breakMinutesFor('long-break', 5), 15)
  assert.equal(breakMinutesFor('break', 5), 5)
})

test('every 4th completed block earns the long break', () => {
  assert.equal(nextBreakMode(1), 'break')
  assert.equal(nextBreakMode(3), 'break')
  assert.equal(nextBreakMode(4), 'long-break')
  assert.equal(nextBreakMode(8), 'long-break')
  assert.equal(nextBreakMode(9), 'break')
})

test('startWork anchors the countdown to an absolute endAt', () => {
  const s = startWork({
    subject: 'Science',
    confidence: 4,
    workMinutes: 50,
    breakMinutes: 10,
    cycles: 3,
    now: NOW,
  })
  assert.equal(s.mode, 'work')
  assert.equal(s.endAt, NOW + 50 * 60_000)
  assert.equal(s.workMinutes, 50)
  assert.equal(s.cycles, 3)
  assert.equal(remainingMs(s, NOW), 50 * 60_000)
})

test('pause freezes the remaining time; resume re-anchors endAt', () => {
  const s = snap()
  const paused = pause(s, NOW + 10 * 60_000)
  assert.equal(paused.pausedRemainingMs, 15 * 60_000)
  // A paused timer's remaining time does not tick away.
  assert.equal(remainingMs(paused, NOW + 60_000), 15 * 60_000)
  const resumed = resume(paused, NOW + 60_000)
  assert.equal(resumed.pausedRemainingMs, null)
  assert.equal(resumed.endAt, NOW + 60_000 + 15 * 60_000)
  // Pausing twice is a no-op; resuming twice keeps the anchor.
  assert.equal(pause(paused, NOW + 61_000), paused)
  assert.equal(resume(resumed, NOW + 62_000), resumed)
})

test('restoreSnapshot: still running -> keep as-is, nothing to log', () => {
  const s = snap() // ends at NOW + 25 min
  const result = restoreSnapshot(s, NOW + 60_000)
  assert.equal(result.snapshot, s) // identity: untouched
  assert.equal(result.completedWork, null)
})

test('restoreSnapshot: work finished while away -> log the full block', () => {
  const s = snap({ subject: 'Science', workMinutes: 50, confidence: 4 })
  const result = restoreSnapshot(s, NOW + 60 * 60_000)
  assert.equal(result.snapshot, null)
  assert.deepEqual(result.completedWork, {
    subject: 'Science',
    minutes: 50,
    confidence: 4,
  })
})

test('restoreSnapshot: a break that ended while away is dropped quietly', () => {
  const s = snap({ mode: 'break', endAt: NOW + 5 * 60_000 })
  const result = restoreSnapshot(s, NOW + 60 * 60_000)
  assert.equal(result.snapshot, null)
  assert.equal(result.completedWork, null)
})

test('restoreSnapshot: paused timers come back paused', () => {
  const s = pause(snap(), NOW + 10 * 60_000)
  const result = restoreSnapshot(s, NOW + 120 * 60_000)
  assert.equal(result.snapshot, s)
  assert.equal(result.completedWork, null)
})

test('serialize/deserialize round-trip survives localStorage strings', () => {
  const s = snap({ cycles: 2, confidence: 5, subject: 'History' })
  assert.equal(deserialize(serialize(s))?.subject, 'History')
  assert.equal(deserialize(serialize(s))?.cycles, 2)
  assert.equal(deserialize(serialize(null)), null)
  assert.equal(deserialize('not json'), null)
  assert.equal(deserialize('{"mode":"work"}'), null) // missing numbers
})

test('startBreak switches mode and length from the same snapshot', () => {
  const work = snap({ mode: 'work', breakMinutes: 5 })
  const brk = startBreak(work, 'break', NOW + 25 * 60_000)
  assert.equal(brk.mode, 'break')
  assert.equal(brk.endAt, NOW + 30 * 60_000)
  const long = startBreak(work, 'long-break', NOW)
  assert.equal(long.endAt, NOW + 15 * 60_000)
})
