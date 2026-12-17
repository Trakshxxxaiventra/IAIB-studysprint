// Insights (Pro tier): heatmap, trends, subject share, lifetime stats, CSV.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  buildDailyMinutes,
  buildHeatmap,
  buildHourHistogram,
  buildSubjectShare,
  buildWeeklyConfidence,
  computeLifetimeStats,
  heatLevel,
  peakHourLabel,
  toCsv,
} from '../src/lib/insights.ts'
import type { SessionRecord } from '../src/lib/types.ts'

const TODAY = '2026-12-09' // a Wednesday

function rec(id: string, date: string, subject: string, minutes: number, confidence = 3, at = '14:00'): SessionRecord {
  return {
    id,
    date,
    subject,
    minutes,
    confidence,
    createdAt: new Date(`${date}T${at}:00`).toISOString(),
    updatedAt: new Date(`${date}T${at}:00`).toISOString(),
  }
}

test('heat level buckets: 0 / <30 / <60 / <120 / 120+', () => {
  assert.equal(heatLevel(0), 0)
  assert.equal(heatLevel(29), 1)
  assert.equal(heatLevel(30), 2)
  assert.equal(heatLevel(59), 2)
  assert.equal(heatLevel(60), 3)
  assert.equal(heatLevel(119), 3)
  assert.equal(heatLevel(120), 4)
})

test('heatmap: 15 weeks x 7 days, anchored on the Monday of this week', () => {
  const records = [rec('a', TODAY, 'Maths', 90)]
  const days = buildHeatmap(records, TODAY)
  assert.equal(days.length, 15 * 7)
  // The last column ends on TODAY (Wednesday) -> row index 2 (Mon=0).
  const lastWeek = days.filter((d) => d.weekIndex === 14)
  assert.equal(lastWeek[2].date, TODAY)
  assert.equal(lastWeek[2].minutes, 90)
  assert.equal(lastWeek[2].level, 3)
  // The first day of the grid is a Monday, 14 weeks back.
  assert.equal(days[0].weekday, 0)
  // Every day outside the window has zero minutes.
  assert.ok(days.every((d) => d.minutes === 0 || d.date === TODAY))
})

test('heatmap: minutes from several sessions on one day sum into one cell', () => {
  const records = [
    rec('a', TODAY, 'Maths', 40),
    rec('b', TODAY, 'Science', 50),
  ]
  const days = buildHeatmap(records, TODAY)
  assert.equal(days.find((d) => d.date === TODAY)?.minutes, 90)
})

test('daily series: 30 points, oldest first, today last, gaps are zero', () => {
  const records = [rec('a', TODAY, 'Maths', 45), rec('b', '2026-11-15', 'Maths', 60)]
  const series = buildDailyMinutes(records, TODAY, 30)
  assert.equal(series.length, 30)
  assert.equal(series[0].date, '2026-11-10')
  assert.equal(series[29].date, TODAY)
  assert.equal(series[29].minutes, 45)
  assert.equal(series[5].minutes, 60) // 2026-11-15 is 24 days before today
  assert.equal(series[10].minutes, 0)
})

test('hour histogram reads the local hour of the creation timestamp', () => {
  const records = [
    rec('a', TODAY, 'Maths', 30, 3, '07:40'),
    rec('b', '2026-12-08', 'Maths', 30, 3, '22:15'),
    rec('c', '2026-12-08', 'Maths', 30, 3, '22:45'),
  ]
  const bins = buildHourHistogram(records)
  assert.equal(bins.length, 24)
  assert.equal(bins[7], 1)
  assert.equal(bins[22], 2)
  assert.equal(bins.reduce((s, n) => s + n, 0), 3)
  assert.equal(peakHourLabel(bins), '10pm-11pm')
})

test('weekly confidence: null for empty weeks, real averages otherwise', () => {
  const records = [
    rec('a', TODAY, 'Maths', 30, 2),
    rec('b', '2026-12-08', 'Maths', 30, 4),
  ]
  const series = buildWeeklyConfidence(records, TODAY, 8)
  assert.equal(series.length, 8)
  assert.equal(series[7].average, 3) // this week: (2 + 4) / 2
  // A week with no sessions reports null, not a misleading 0.
  const empty = buildWeeklyConfidence([], TODAY, 4)
  assert.ok(empty.every((p) => p.average === null))
})

test('subject share: all-time minutes, grouped case-insensitively, sorted desc', () => {
  const records = [
    rec('a', TODAY, 'Maths', 90),
    rec('b', '2026-12-08', 'maths', 30), // same subject, lowercase
    rec('c', '2026-12-07', 'Science', 30),
  ]
  const share = buildSubjectShare(records)
  assert.deepEqual(
    share.map((s) => [s.subject, s.minutes, s.percent]),
    [['Maths', 120, 80], ['Science', 30, 20]]
  )
})

test('lifetime stats aggregate everything the stat row shows', () => {
  const records = [
    rec('a', TODAY, 'Maths', 60, 4),
    rec('b', TODAY, 'Maths', 30, 2),
    rec('c', '2026-12-07', 'Science', 45, 3),
  ]
  const stats = computeLifetimeStats(records, [], [], TODAY)
  assert.equal(stats.totalMinutes, 135)
  assert.equal(stats.totalSessions, 3)
  assert.equal(stats.activeDays, 2)
  assert.equal(stats.avgSessionMinutes, 45)
  assert.equal(stats.avgConfidence, 3)
  assert.equal(stats.bestDay?.date, TODAY)
  assert.equal(stats.bestDay?.minutes, 90)
  assert.equal(stats.dueCount, 0)
})

test('CSV export: header first, newest first, commas and quotes escaped', () => {
  const records = [
    rec('a', '2026-12-07', 'Maths, Advanced', 45),
    rec('b', TODAY, 'Science "tricky" unit', 30),
  ]
  const csv = toCsv(records)
  const lines = csv.split('\n')
  assert.equal(lines[0], 'id,date,subject,minutes,confidence,createdAt,updatedAt')
  assert.equal(lines.length, 3)
  // Newest first: today's record is the second line.
  assert.ok(lines[1].startsWith('b,'))
  assert.ok(lines[1].includes('"Science ""tricky"" unit"'))
  assert.ok(lines[2].includes('"Maths, Advanced"'))
})

// ---- CSV formula injection (security pass) -----------------------------------
// A subject that starts with =, +, -, @ or a tab would execute as a formula
// when the export is opened in Excel/LibreOffice; the export prefixes an
// apostrophe so spreadsheet apps treat the cell as text.

test('CSV export: formula-looking subjects are neutralized with an apostrophe', () => {
  const records = [
    rec('d1', '2026-12-07', '=HYPERLINK("http://evil.example","click me")', 20),
    rec('d2', '2026-12-07', '+SUM(1,2)', 20),
    rec('d3', '2026-12-07', '-2+3|cmd', 20),
    rec('d4', '2026-12-07', '@SUM(A1:A2)', 20),
  ]
  const csv = toCsv(records)
  // The essential property: every dangerous subject cell (CSV quoting
  // removed) starts with a protective apostrophe followed by its trigger.
  for (const line of csv.split('\n').slice(1)) {
    const subjectCell = (line.split(',')[2] ?? '').replace(/"/g, '')
    assert.ok(/^'[=+@-]/.test(subjectCell), `line not neutralized: ${line}`)
  }
})

test('CSV export: ordinary subjects are unchanged (no stray apostrophes)', () => {
  const csv = toCsv([rec('p1', TODAY, 'Maths', 30)])
  const line = csv.split('\n')[1]
  assert.ok(line.includes(',Maths,'))
  assert.ok(!line.includes("'"))
})
