// The recalculate engine verified against the hand-computed demo dataset
// (blueprint Section 12.2) plus F3/F6 acceptance behavior.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { computeDashboard, sortNewestFirst } from '../src/lib/engine.ts'
import { buildDemoData } from '../src/lib/demo.ts'
import type { SessionRecord } from '../src/lib/types.ts'

const TODAY = '2026-12-09'

function demoRecords(): SessionRecord[] {
  return buildDemoData(TODAY).records
}

test('demo dataset: 7-day total is exactly 180 minutes (3 hours)', () => {
  const d = computeDashboard(demoRecords(), { weeklyGoalHours: 10, examDate: null }, TODAY)
  assert.equal(d.weekTotalMinutes, 180)
})

test('demo dataset: per-subject minutes Maths 105, Science 45, English 30', () => {
  const d = computeDashboard(demoRecords(), { weeklyGoalHours: 10, examDate: null }, TODAY)
  assert.deepEqual(
    d.perSubject.map((s) => [s.subject, s.minutes]),
    [
      ['Maths', 105],
      ['Science', 45],
      ['English', 30],
    ]
  )
})

test('demo dataset: weakest subject is Science with confidence 2', () => {
  const d = computeDashboard(demoRecords(), { weeklyGoalHours: 10, examDate: null }, TODAY)
  assert.deepEqual(d.weakestSubject, { subject: 'Science', confidence: 2 })
})

test('demo dataset: progress is 3 of 10 hours = 30 percent, not reached', () => {
  const d = computeDashboard(demoRecords(), { weeklyGoalHours: 10, examDate: null }, TODAY)
  assert.equal(d.progressPercent, 30)
  assert.equal(d.goalReached, false)
  assert.equal(d.remainingMinutes, 420)
})

test('demo dataset: both required alerts fire verbatim', () => {
  const d = computeDashboard(demoRecords(), { weeklyGoalHours: 10, examDate: null }, TODAY)
  const neglect = d.alerts.find((a) => a.id === 'neglect:science')
  assert.equal(
    neglect?.text,
    "You haven't studied Science for 3 days. Time to revise it!"
  )
  const gap = d.alerts.find((a) => a.id === 'gap')
  assert.equal(gap?.text, "You're 7 hours short of this week's target.")
})

test('demo dataset: history order is newest first (date desc)', () => {
  const d = computeDashboard(demoRecords(), { weeklyGoalHours: 10, examDate: null }, TODAY)
  const order = d.sortedRecords.map((r) => [r.subject, r.date])
  assert.deepEqual(order, [
    ['Maths', TODAY],
    ['English', '2026-12-07'],
    ['Science', '2026-12-06'],
    ['Maths', '2026-12-04'],
    ['History', '2026-12-02'],
    ['Science', '2026-12-01'],
    ['Maths', '2026-11-30'],
  ])
})

test('F6 acceptance: logging Science today removes the Science neglect alert', () => {
  const records = demoRecords()
  records.push({
    id: 'new',
    date: TODAY,
    subject: 'Science',
    minutes: 30,
    confidence: 3,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  })
  const d = computeDashboard(records, { weeklyGoalHours: 10, examDate: null }, TODAY)
  assert.equal(d.alerts.find((a) => a.id === 'neglect:science'), undefined)
  // The alert area still shows the gap alert and now 3.5 h logged.
  assert.equal(d.weekTotalMinutes, 210)
})

test('F6 acceptance: reaching the goal swaps the gap for the success message', () => {
  const records = demoRecords()
  // 7 more hours in the week -> 10 h total = goal reached.
  records.push({
    id: 'big',
    date: TODAY,
    subject: 'Maths',
    minutes: 420,
    confidence: 4,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  })
  const d = computeDashboard(records, { weeklyGoalHours: 10, examDate: null }, TODAY)
  assert.equal(d.goalReached, true)
  assert.equal(d.alerts.find((a) => a.id === 'gap'), undefined)
  assert.ok(d.alerts.some((a) => a.text === 'Weekly target reached - great work!'))
})

test('F3 acceptance: deleting the only record of a subject recomputes cleanly', () => {
  const records = demoRecords().filter((r) => r.subject !== 'English')
  const d = computeDashboard(records, { weeklyGoalHours: 10, examDate: null }, TODAY)
  assert.equal(d.perSubject.some((s) => s.subject === 'English'), false)
  assert.equal(d.weekTotalMinutes, 150)
  assert.equal(d.weakestSubject?.subject, 'Science')
})

test('weakest subject tie-breaks by fewer minutes, then alphabetically', () => {
  const records = [
    rec('a', TODAY, 'Biology', 120, 2),
    rec('b', TODAY, 'Art', 30, 2),
  ]
  const d = computeDashboard(records, { weeklyGoalHours: 5, examDate: null }, TODAY)
  // Both have lowest confidence 2; Art has fewer minutes -> Art is weakest.
  assert.equal(d.weakestSubject?.subject, 'Art')
})

test('subjects with no records in the window are excluded from the weakest verdict', () => {
  const records = [rec('old', '2026-11-01', 'Old Subject', 60, 1)]
  const d = computeDashboard(records, { weeklyGoalHours: 5, examDate: null }, TODAY)
  assert.equal(d.weakestSubject, null)
  // ...but the neglect alert still covers it.
  assert.ok(d.alerts.some((a) => a.id === 'neglect:old subject'))
})

test('progress bar caps at 100 percent while the goal is exceeded', () => {
  const records = [rec('big', TODAY, 'Maths', 900, 4)]
  const d = computeDashboard(records, { weeklyGoalHours: 10, examDate: null }, TODAY)
  assert.equal(d.progressPercent, 100)
  assert.equal(d.goalReached, true)
  assert.equal(d.remainingMinutes, 0)
})

test('streak counts consecutive days ending today', () => {
  const records = [
    rec('1', TODAY, 'Maths', 30, 3),
    rec('2', '2026-12-08', 'Maths', 30, 3),
    rec('3', '2026-12-07', 'Maths', 30, 3),
    rec('4', '2026-12-05', 'Maths', 30, 3), // gap on the 6th breaks the chain
  ]
  const d = computeDashboard(records, { weeklyGoalHours: 5, examDate: null }, TODAY)
  assert.equal(d.streakDays, 3)
})

test('streak survives until the day is over (yesterday counts when today is empty)', () => {
  const records = [
    rec('1', '2026-12-08', 'Maths', 30, 3),
    rec('2', '2026-12-07', 'Maths', 30, 3),
  ]
  const d = computeDashboard(records, { weeklyGoalHours: 5, examDate: null }, TODAY)
  assert.equal(d.streakDays, 2)
})

test('exam countdown counts days to a future exam and hides past exams', () => {
  const future = computeDashboard([], { weeklyGoalHours: 5, examDate: '2026-12-19' }, TODAY)
  assert.equal(future.daysToExam, 10)
  const past = computeDashboard([], { weeklyGoalHours: 5, examDate: '2026-12-01' }, TODAY)
  assert.equal(past.daysToExam, null)
  const none = computeDashboard([], { weeklyGoalHours: 5, examDate: null }, TODAY)
  assert.equal(none.daysToExam, null)
})

test('subject grouping is case-insensitive with canonical display', () => {
  const records = [
    rec('1', TODAY, 'maths', 30, 4),
    rec('2', '2026-12-08', 'Maths', 30, 4),
  ]
  const d = computeDashboard(records, { weeklyGoalHours: 5, examDate: null }, TODAY)
  assert.equal(d.perSubject.length, 1)
  assert.equal(d.perSubject[0].subject, 'maths') // most recent casing wins
  assert.equal(d.perSubject[0].minutes, 60)
})

test('same-date records sort by createdAt, newest first', () => {
  const records = [
    rec('1', TODAY, 'Early', 10, 3, '2026-12-09T08:00:00.000Z'),
    rec('2', TODAY, 'Late', 10, 3, '2026-12-09T20:00:00.000Z'),
  ]
  const sorted = sortNewestFirst(records)
  assert.equal(sorted[0].subject, 'Late')
})

test('empty state: a brand-new visitor has no alerts except the gap', () => {
  const d = computeDashboard([], { weeklyGoalHours: 10, examDate: null }, TODAY)
  assert.equal(d.weekTotalMinutes, 0)
  assert.deepEqual(d.perSubject, [])
  assert.equal(d.weakestSubject, null)
  assert.equal(d.streakDays, 0)
  assert.ok(d.alerts.some((a) => a.kind === 'gap'))
  assert.equal(d.alerts.length, 1)
})

function rec(
  id: string,
  date: string,
  subject: string,
  minutes: number,
  confidence: number,
  createdAt = '2026-12-09T10:00:00.000Z'
): SessionRecord {
  return {
    id,
    date,
    subject,
    minutes,
    confidence,
    createdAt,
    updatedAt: createdAt,
  }
}
