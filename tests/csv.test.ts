// CSV import tests (Wave 3). The headline guarantee: toCsv() from the
// Insights export parses back through parseCsvSessions with zero errors and
// byte-identical values - export -> import round-trips, commas, quotes,
// newlines and all. Everything else pins the defensive edges: the minimal
// header, line endings, the exact validation messages on the right rows.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { CSV_MAX_ROWS, parseCsvSessions } from '../src/lib/csv.ts'
import { toCsv } from '../src/lib/insights.ts'
import { MESSAGES } from '../src/lib/validation.ts'
import type { SessionRecord } from '../src/lib/types.ts'

const TODAY = '2026-12-09'

function rec(id: string, date: string, subject: string, minutes: number, confidence: number): SessionRecord {
  return {
    id,
    date,
    subject,
    minutes,
    confidence,
    createdAt: `${date}T14:00:00.000Z`,
    updatedAt: `${date}T14:00:00.000Z`,
  }
}

test('round-trip: the export parses back with zero errors and identical values', () => {
  const records = [
    rec('a', '2026-12-09', 'Maths, Advanced', 45, 4),
    rec('b', '2026-12-08', 'Science "tricky" unit', 30, 3),
    rec('c', '2026-12-07', 'History\nChapter 3 notes', 60, 2),
    rec('d', '2026-12-06', 'Plain revision', 15, 5),
  ]
  const parsed = parseCsvSessions(toCsv(records), TODAY)
  assert.ok(parsed.ok)
  if (!parsed.ok) return
  assert.equal(parsed.rows.length, 4)
  // Every exported row is importable: the form's rule table clears them all.
  assert.ok(parsed.rows.every((row) => Object.keys(row.errors).length === 0))
  const bySubject = new Map(parsed.rows.map((row) => [row.values.subject, row.values]))
  assert.equal(bySubject.get('Maths, Advanced')?.minutes, '45')
  assert.equal(bySubject.get('Science "tricky" unit')?.confidence, '3')
  assert.equal(bySubject.get('History\nChapter 3 notes')?.date, '2026-12-07')
  assert.equal(bySubject.get('Plain revision')?.date, '2026-12-06')
})

test('minimal 4-column header parses with values in the right columns', () => {
  const parsed = parseCsvSessions('date,subject,minutes,confidence\n2026-12-08,Maths,45,4', TODAY)
  assert.ok(parsed.ok)
  if (!parsed.ok) return
  assert.equal(parsed.rows.length, 1)
  assert.deepEqual(parsed.rows[0].values, {
    date: '2026-12-08',
    subject: 'Maths',
    minutes: '45',
    confidence: '4',
  })
  assert.deepEqual(parsed.rows[0].errors, {})
  // Line numbers are physical: header on line 1, data on line 2.
  assert.equal(parsed.rows[0].line, 2)
})

test('header matching is case-insensitive and trims cell padding', () => {
  const upper = parseCsvSessions(
    'ID,DATE,SUBJECT,MINUTES,CONFIDENCE,CREATEDAT,UPDATEDAT\nx,2026-12-08,Maths,45,4,t,u',
    TODAY
  )
  assert.ok(upper.ok)
  if (!upper.ok) return
  assert.equal(upper.rows[0].values.subject, 'Maths')

  const padded = parseCsvSessions(
    'Date , Subject , Minutes , Confidence\n2026-12-08,Maths,45,4',
    TODAY
  )
  assert.ok(padded.ok)
  if (!padded.ok) return
  assert.equal(padded.rows.length, 1)
})

test('CRLF line endings parse the same as LF', () => {
  const csv = 'date,subject,minutes,confidence\r\n2026-12-08,Maths,45,4\r\n2026-12-07,Science,30,2\r\n'
  const parsed = parseCsvSessions(csv, TODAY)
  assert.ok(parsed.ok)
  if (!parsed.ok) return
  assert.equal(parsed.rows.length, 2)
  assert.equal(parsed.rows[0].values.subject, 'Maths')
  assert.equal(parsed.rows[1].values.subject, 'Science')
})

test('quoted cells keep embedded commas and "" escapes intact', () => {
  const csv =
    'id,date,subject,minutes,confidence,createdAt,updatedAt\n' +
    'x,2026-12-08,"Maths, plus ""fun""",45,4,2026-12-08T10:00:00.000Z,2026-12-08T10:00:00.000Z'
  const parsed = parseCsvSessions(csv, TODAY)
  assert.ok(parsed.ok)
  if (!parsed.ok) return
  assert.equal(parsed.rows[0].values.subject, 'Maths, plus "fun"')
  assert.ok(Object.keys(parsed.rows[0].errors).length === 0)
})

test('a wrong header is rejected with the exact CSV_HEADER message', () => {
  // Completely foreign header.
  assert.deepEqual(parseCsvSessions('foo,bar,baz\n1,2,3', TODAY), {
    ok: false,
    error: MESSAGES.CSV_HEADER,
  })
  // Near-miss: right names, wrong order.
  assert.deepEqual(
    parseCsvSessions('subject,date,minutes,confidence\nMaths,2026-12-08,45,4', TODAY),
    { ok: false, error: MESSAGES.CSV_HEADER }
  )
  // Extra column bolted onto the minimal header.
  assert.deepEqual(
    parseCsvSessions('date,subject,minutes,confidence,notes\n2026-12-08,Maths,45,4,x', TODAY),
    { ok: false, error: MESSAGES.CSV_HEADER }
  )
  // No content at all: no header to match.
  assert.deepEqual(parseCsvSessions('', TODAY), { ok: false, error: MESSAGES.CSV_HEADER })
  assert.deepEqual(parseCsvSessions('\n \n', TODAY), { ok: false, error: MESSAGES.CSV_HEADER })
})

test('invalid rows carry the exact form messages on the right rows', () => {
  const csv = [
    'date,subject,minutes,confidence',
    '2026-12-08,Maths,45,4', // line 2: valid
    '2026-12-08,,45,4', // line 3: empty subject
    '2026-12-08,Maths,0,4', // line 4: zero minutes
    '2026-12-10,Maths,45,4', // line 5: future date (TODAY is 2026-12-09)
    '2026-12-08,Maths,45,9', // line 6: confidence out of range
    '2026-12-08,Science,30,3', // line 7: valid
  ].join('\n')
  const parsed = parseCsvSessions(csv, TODAY)
  assert.ok(parsed.ok)
  if (!parsed.ok) return
  assert.equal(parsed.rows.length, 6)
  assert.deepEqual(parsed.rows[0].errors, {})
  assert.equal(parsed.rows[1].errors.subject, MESSAGES.SUBJECT_REQUIRED)
  assert.equal(parsed.rows[2].errors.minutes, MESSAGES.MINUTES_POSITIVE)
  assert.equal(parsed.rows[3].errors.date, MESSAGES.DATE_FUTURE)
  assert.equal(parsed.rows[4].errors.confidence, MESSAGES.CONFIDENCE_RANGE)
  assert.deepEqual(parsed.rows[5].errors, {})
  // Line numbers point at the physical file lines (used in skip reasons).
  assert.equal(parsed.rows[3].line, 5)
})

test('completely blank lines are skipped without becoming rows', () => {
  const csv =
    'date,subject,minutes,confidence\n\n2026-12-08,Maths,45,4\n   \n2026-12-07,Science,30,2\n\n'
  const parsed = parseCsvSessions(csv, TODAY)
  assert.ok(parsed.ok)
  if (!parsed.ok) return
  assert.equal(parsed.rows.length, 2)
  assert.equal(parsed.rows[0].values.subject, 'Maths')
  assert.equal(parsed.rows[1].values.subject, 'Science')
})

test('imports are capped at 2000 rows, kept in file order', () => {
  const lines = ['date,subject,minutes,confidence']
  for (let i = 0; i < CSV_MAX_ROWS + 50; i++) {
    lines.push(`2026-12-01,Subject ${i},30,3`)
  }
  const parsed = parseCsvSessions(lines.join('\n'), TODAY)
  assert.ok(parsed.ok)
  if (!parsed.ok) return
  assert.equal(parsed.rows.length, CSV_MAX_ROWS)
  assert.equal(parsed.rows[0].values.subject, 'Subject 0')
  assert.equal(parsed.rows[CSV_MAX_ROWS - 1].values.subject, 'Subject 1999')
})

test('short rows read missing columns as empty strings and fail validation honestly', () => {
  const csv = 'date,subject,minutes,confidence\n2026-12-08,Maths'
  const parsed = parseCsvSessions(csv, TODAY)
  assert.ok(parsed.ok)
  if (!parsed.ok) return
  assert.equal(parsed.rows.length, 1)
  assert.equal(parsed.rows[0].values.minutes, '')
  assert.equal(parsed.rows[0].values.confidence, '')
  assert.equal(parsed.rows[0].errors.minutes, MESSAGES.MINUTES_POSITIVE)
  assert.equal(parsed.rows[0].errors.confidence, MESSAGES.CONFIDENCE_RANGE)
})
