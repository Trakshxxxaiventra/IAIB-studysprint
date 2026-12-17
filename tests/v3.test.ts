// Wave 2 (schema v3) tests: subject profiles + syllabus topics survive a full
// storage round-trip, older snapshots migrate forward, snapshots never accept
// a newer schema, the color resolver is deterministic, syllabus progress is
// exact, and the personal-records math is verified against a hand-computed
// fixture.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  emptyStudyData,
  parseStudyData,
} from '../src/lib/storage.ts'
import {
  validateSnapshot,
  validateSubjectProfileStructure,
  validateTopicStructure,
  withSubjectProfile,
  withTopicTimestamps,
} from '../src/lib/validation.ts'
import {
  colorForSubject,
  fallbackColorFor,
  groupSyllabus,
  subjectGoalMinutes,
  subjectKey,
  SUBJECT_PALETTE,
} from '../src/lib/subjects.ts'
import { computePersonalBests } from '../src/lib/records.ts'
import type { StudyData, SubjectProfile, SyllabusTopic } from '../src/lib/types.ts'

const TODAY = '2026-12-10'

function record(date: string, subject: string, minutes: number, source?: 'manual' | 'timer') {
  return {
    id: `r-${date}-${subject}-${minutes}`,
    date,
    subject,
    minutes,
    confidence: 3,
    createdAt: `${date}T10:00:00.000Z`,
    updatedAt: `${date}T10:00:00.000Z`,
    ...(source ? { source } : {}),
  }
}

const PROFILE: SubjectProfile = { key: 'maths', name: 'Maths', color: '#4f46e5', weeklyGoalMinutes: 300 }
const TOPIC: SyllabusTopic = {
  id: 't1',
  subject: 'Maths',
  title: 'Quadratic equations',
  done: true,
  completedAt: '2026-12-05T09:00:00.000Z',
  createdAt: '2026-12-01T09:00:00.000Z',
}

// ---- schema v3 shape ----

test('empty snapshot is a full v3 snapshot', () => {
  const data = emptyStudyData()
  assert.equal(data.schemaVersion, 3)
  assert.deepEqual(data.subjects, [])
  assert.deepEqual(data.topics, [])
})

test('parseStudyData round-trips v3 subjects and topics', () => {
  const raw = JSON.stringify({
    schemaVersion: 3,
    settings: { weeklyGoalHours: 10, examDate: null },
    records: [],
    flashcards: [],
    reviews: [],
    subjects: [PROFILE],
    topics: [TOPIC],
  })
  const data = parseStudyData(raw)
  assert.equal(data.schemaVersion, 3)
  assert.deepEqual(data.subjects, [PROFILE])
  assert.deepEqual(data.topics, [TOPIC])
})

test('parseStudyData migrates a v2 snapshot forward with empty v3 fields', () => {
  const raw = JSON.stringify({
    schemaVersion: 2,
    settings: { weeklyGoalHours: 5, examDate: null },
    records: [record(TODAY, 'Maths', 30)],
    flashcards: [],
    reviews: [],
  })
  const data = parseStudyData(raw)
  assert.equal(data.schemaVersion, 3)
  assert.equal(data.records.length, 1)
  assert.deepEqual(data.subjects, [])
  assert.deepEqual(data.topics, [])
})

test('parseStudyData drops a corrupt profile and a corrupt topic, keeps the rest', () => {
  const raw = JSON.stringify({
    schemaVersion: 3,
    settings: {},
    records: [],
    flashcards: [],
    reviews: [],
    subjects: [PROFILE, { key: 'bad', name: 'Bad', color: 'not-a-color' }],
    topics: [TOPIC, { id: 'x', subject: 'Maths', title: '', done: false }],
  })
  const data = parseStudyData(raw)
  assert.deepEqual(data.subjects, [PROFILE])
  assert.deepEqual(data.topics, [TOPIC])
})

test('parseStudyData collapses duplicate profile keys last-wins', () => {
  const raw = JSON.stringify({
    schemaVersion: 3,
    settings: {},
    subjects: [
      { key: 'maths', name: 'Maths', color: '#0284c7', weeklyGoalMinutes: null },
      { key: 'maths', name: 'maths', color: '#4f46e5', weeklyGoalMinutes: 120 },
    ],
  })
  const data = parseStudyData(raw)
  assert.equal(data.subjects.length, 1)
  assert.equal(data.subjects[0].color, '#4f46e5')
  assert.equal(data.subjects[0].weeklyGoalMinutes, 120)
  assert.equal(data.subjects[0].name, 'maths')
})

// ---- the API/sync gate ----

test('validateSnapshot accepts a v3 payload and normalizes it', () => {
  const result = validateSnapshot(
    {
      schemaVersion: 3,
      settings: { weeklyGoalHours: 10 },
      records: [record(TODAY, 'Maths', 30)],
      subjects: [PROFILE],
      topics: [TOPIC],
    },
    TODAY
  )
  assert.ok(result.ok)
  if (!result.ok) return
  assert.equal(result.data.schemaVersion, 3)
  assert.deepEqual(result.data.subjects, [PROFILE])
  assert.deepEqual(result.data.topics, [TOPIC])
})

test('validateSnapshot still accepts v1 and v2 payloads (old cloud backups)', () => {
  const v1 = validateSnapshot(
    { schemaVersion: 1, settings: { weeklyGoalHours: 8 }, records: [record(TODAY, 'Maths', 30)] },
    TODAY
  )
  assert.ok(v1.ok)
  if (v1.ok) {
    assert.equal(v1.data.schemaVersion, 3)
    assert.deepEqual(v1.data.subjects, [])
    assert.deepEqual(v1.data.topics, [])
  }
  const v2 = validateSnapshot({ schemaVersion: 2 }, TODAY)
  assert.ok(!v2.ok) // no records array
})

test('validateSnapshot rejects a schema newer than 3', () => {
  const result = validateSnapshot({ schemaVersion: 4, records: [] }, TODAY)
  assert.ok(!result.ok)
})

test('validateSnapshot rejects a bad profile and a bad topic', () => {
  const badColor = validateSnapshot(
    { schemaVersion: 3, records: [], subjects: [{ key: 'm', name: 'M', color: 'blue' }] },
    TODAY
  )
  assert.ok(!badColor.ok)
  const badTopic = validateSnapshot(
    { schemaVersion: 3, records: [], topics: [{ id: 't', subject: 'M', title: 'x', done: 'yes' }] },
    TODAY
  )
  assert.ok(!badTopic.ok)
})

// ---- structural validators + normalizers ----

test('profile validator accepts valid input and rejects bad colors/goals', () => {
  assert.equal(validateSubjectProfileStructure(PROFILE), null)
  assert.notEqual(validateSubjectProfileStructure({ ...PROFILE, color: '#12345' }), null)
  assert.notEqual(validateSubjectProfileStructure({ ...PROFILE, weeklyGoalMinutes: 10 }), null)
  assert.notEqual(validateSubjectProfileStructure({ ...PROFILE, weeklyGoalMinutes: 20000 }), null)
})

test('topic validator accepts valid input and rejects bad shapes', () => {
  assert.equal(validateTopicStructure(TOPIC), null)
  assert.notEqual(validateTopicStructure({ ...TOPIC, done: 'true' }), null)
  assert.notEqual(validateTopicStructure({ ...TOPIC, title: '' }), null)
})

test('withSubjectProfile normalizes casing, color and goal', () => {
  const profile = withSubjectProfile({
    key: '  MATHS ',
    name: ' maths ',
    color: '#0284C7',
    weeklyGoalMinutes: 999999,
  })
  assert.deepEqual(profile, {
    key: 'maths',
    name: 'maths',
    color: '#0284c7',
    weeklyGoalMinutes: null,
  })
})

test('withTopicTimestamps fills missing timestamps defensively', () => {
  const topic = withTopicTimestamps({
    id: 't9',
    subject: ' Maths ',
    title: ' Limits ',
    done: 'no' as unknown as boolean,
  })
  assert.equal(topic.subject, 'Maths')
  assert.equal(topic.title, 'Limits')
  assert.equal(topic.done, false)
  assert.equal(topic.completedAt, null)
  assert.ok(typeof topic.createdAt === 'string')
})

// ---- colors ----

test('colorForSubject prefers the stored profile', () => {
  assert.equal(colorForSubject('maths', [PROFILE]), '#4f46e5')
  assert.equal(colorForSubject('MATHS', [PROFILE]), '#4f46e5')
})

test('fallback color is deterministic and drawn from the palette', () => {
  const a = fallbackColorFor('Physics')
  const b = fallbackColorFor('physics ')
  assert.equal(a, b)
  assert.ok(SUBJECT_PALETTE.includes(a))
  assert.notEqual(fallbackColorFor('Maths'), fallbackColorFor('Science'))
})

test('subjectGoalMinutes returns the goal or null', () => {
  assert.equal(subjectGoalMinutes('Maths', [PROFILE]), 300)
  assert.equal(subjectGoalMinutes('English', [PROFILE]), null)
  assert.equal(subjectKey('  English '), 'english')
})

// ---- syllabus grouping ----

test('groupSyllabus groups case-insensitively and computes progress', () => {
  const topics: SyllabusTopic[] = [
    TOPIC,
    { ...TOPIC, id: 't2', subject: 'maths', title: 'Trigonometry', done: false, completedAt: null },
    { ...TOPIC, id: 't3', subject: 'Science', title: 'Cell biology', done: false, completedAt: null },
    { ...TOPIC, id: 't4', subject: 'Science', title: 'Newton\u2019s laws', done: true, completedAt: '2026-12-06T09:00:00.000Z' },
  ]
  const { groups, done, total, percent } = groupSyllabus(topics, [PROFILE])
  assert.equal(groups.length, 2)
  const maths = groups.find((g) => g.key === 'maths')
  const science = groups.find((g) => g.key === 'science')
  assert.ok(maths && science)
  assert.equal(maths.total, 2)
  assert.equal(maths.done, 1)
  assert.equal(maths.percent, 50)
  assert.equal(maths.goalMinutes, 300)
  assert.equal(science.percent, 50)
  assert.equal(done, 2)
  assert.equal(total, 4)
  assert.equal(percent, 50)
})

// ---- personal records ----

test('computePersonalBests matches a hand-computed fixture', () => {
  const data: StudyData = {
    schemaVersion: 3,
    settings: { weeklyGoalHours: 10, examDate: null },
    records: [
      record('2026-12-04', 'Maths', 60, 'timer'),
      record('2026-12-04', 'Science', 30),
      record('2026-12-05', 'Maths', 45),
      record('2026-12-06', 'Maths', 90), // biggest session
      // gap on the 7th - streak broken
      record('2026-12-08', 'English', 20),
      record('2026-12-09', 'English', 20),
      record('2026-12-10', 'History', 20),
      record('2026-12-01', 'History', 15), // before the best window
    ],
    flashcards: [],
    reviews: [
      { id: 'v1', cardId: 'c1', subject: 'Maths', rating: 'good', date: '2026-12-05', createdAt: '2026-12-05T10:00:00.000Z' },
      { id: 'v2', cardId: 'c2', subject: 'Maths', rating: 'easy', date: '2026-12-05', createdAt: '2026-12-05T10:05:00.000Z' },
      { id: 'v3', cardId: 'c3', subject: 'Maths', rating: 'again', date: '2026-12-06', createdAt: '2026-12-06T10:00:00.000Z' },
    ],
    subjects: [],
    topics: [],
  }
  const bests = computePersonalBests(data)
  assert.equal(bests.totalSessions, 8)
  assert.equal(bests.totalMinutes, 300)
  assert.equal(bests.studyDays, 7)
  // Best day: Dec 4 = 90 minutes.
  assert.equal(bests.bestDayMinutes, 90)
  assert.equal(bests.bestDayDate, '2026-12-04')
  // Longest streak: two 3-day runs (Dec 4-6 and Dec 8-10). The first
  // strictly-greater run wins, so the streak ends Dec 6.
  assert.equal(bests.longestStreakDays, 3)
  assert.equal(bests.longestStreakEnd, '2026-12-06')
  // Biggest rolling 7-day window ends Dec 10 (spans Dec 4..10):
  // 90 + 45 + 90 + 20 + 20 + 20 = 285.
  assert.equal(bests.biggest7DaysMinutes, 285)
  assert.equal(bests.biggest7DaysEnd, '2026-12-10')
  assert.equal(bests.biggestSessionMinutes, 90)
  assert.equal(bests.biggestSessionSubject, 'Maths')
  assert.equal(bests.biggestSessionDate, '2026-12-06')
  assert.equal(bests.timerBlocks, 1)
  assert.equal(bests.averageSessionMinutes, 38) // 300/8 = 37.5 -> 38
  assert.equal(bests.mostReviewsInDay, 2)
})

test('computePersonalBests handles the empty snapshot', () => {
  const bests = computePersonalBests(emptyStudyData())
  assert.equal(bests.totalSessions, 0)
  assert.equal(bests.longestStreakDays, 0)
  assert.equal(bests.longestStreakEnd, null)
  assert.equal(bests.bestDayDate, null)
  assert.equal(bests.mostReviewsInDay, 0)
})
