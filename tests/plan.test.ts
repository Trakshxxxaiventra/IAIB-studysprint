// Study-plan normalize/toggle tests (Pro tier). The plan never enters the app
// un-normalized: the server route runs the same normalizePlan the client uses.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  normalizePlan,
  planPercent,
  togglePlanTask,
  type StudyPlan,
} from '../src/lib/plan.ts'

const VALID_PLAN = {
  createdAt: '2026-01-10T09:00:00.000Z',
  title: 'Exam sprint',
  days: [
    {
      label: 'Day 1 - Sat 10 Jan',
      focus: 'Science - weakest subject repair',
      tasks: [
        { text: 'Review 10 due cards', minutes: 20, done: true },
        { text: 'Read chapter 4 and make notes', minutes: 45, done: false },
      ],
    },
    {
      label: 'Day 2 - Sun 11 Jan',
      focus: 'Maths - timed practice',
      tasks: [{ text: 'Past paper, timed', minutes: 60, done: false }],
    },
  ],
}

test('a well-formed plan passes through with all fields intact', () => {
  const plan = normalizePlan(VALID_PLAN)
  assert.ok(plan)
  assert.equal(plan.title, 'Exam sprint')
  assert.equal(plan.days.length, 2)
  assert.equal(plan.days[0].tasks[0].done, true)
  assert.equal(plan.days[1].tasks[0].minutes, 60)
})

test('junk days and tasks are dropped, not fatal', () => {
  const plan = normalizePlan({
    ...VALID_PLAN,
    days: [
      null,
      'not a day',
      { label: 'Good day', tasks: [{ text: 'Fine', minutes: 30 }, { text: '' }, 'junk'] },
      { label: '', tasks: [{ text: 'orphan day' }] },
    ],
  })
  assert.ok(plan)
  assert.equal(plan.days.length, 1)
  assert.equal(plan.days[0].tasks.length, 1)
  assert.equal(plan.days[0].tasks[0].text, 'Fine')
})

test('a plan with zero usable days is null', () => {
  assert.equal(normalizePlan({ days: [] }), null)
  assert.equal(normalizePlan({ days: [{ label: 'x', tasks: [] }] }), null)
  assert.equal(normalizePlan('nonsense'), null)
  assert.equal(normalizePlan(null), null)
})

test('titles, labels and task text are clamped; default title applied', () => {
  const long = 'x'.repeat(500)
  const plan = normalizePlan({
    days: [{ label: long, focus: long, tasks: [{ text: long, minutes: 9999 }] }],
  })
  assert.ok(plan)
  assert.equal(plan.title, 'Study plan')
  assert.ok((plan.days[0].label.length ?? 0) <= 120)
  assert.ok((plan.days[0].tasks[0].text.length ?? 0) <= 300)
  assert.equal(plan.days[0].tasks[0].minutes, 600)
})

test('too many days or tasks are sliced to the caps', () => {
  const plan = normalizePlan({
    ...VALID_PLAN,
    days: Array.from({ length: 30 }, (_, i) => ({
      label: `Day ${i}`,
      tasks: Array.from({ length: 10 }, (_, j) => ({ text: `t${j}`, minutes: 10 })),
    })),
  })
  assert.ok(plan)
  assert.equal(plan.days.length, 14)
  assert.ok(plan.days.every((d) => d.tasks.length <= 5))
})

test('togglePlanTask flips exactly one task', () => {
  const base = normalizePlan(VALID_PLAN) as StudyPlan
  assert.equal(base.days[0].tasks[1].done, false)
  const toggled = togglePlanTask(base, 0, 1)
  assert.equal(toggled.days[0].tasks[1].done, true)
  // The original is untouched (pure function).
  assert.equal(base.days[0].tasks[1].done, false)
  // Everything else identical.
  assert.equal(toggled.days[1].tasks[0].done, false)
  assert.equal(toggled.days[0].tasks[0].done, true)
})

test('planPercent counts every task across all days', () => {
  const base = normalizePlan(VALID_PLAN) as StudyPlan
  assert.equal(planPercent(base), Math.round((1 / 3) * 100))
  const allDone = togglePlanTask(togglePlanTask(base, 1, 0), 0, 1)
  assert.equal(planPercent(allDone), 100)
})

test('missing minutes default to null (free-form task)', () => {
  const plan = normalizePlan({
    days: [{ label: 'Day 1', tasks: [{ text: 'Free reading' }] }],
  })
  assert.ok(plan)
  assert.equal(plan.days[0].tasks[0].minutes, null)
})
