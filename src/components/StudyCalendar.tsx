'use client'

// StudyCalendar (History tab, "Month in view"): a one-month grid of study
// minutes derived purely from the session records History already shows - no
// extra storage and no second source of truth. Clicking a day wires into the
// SAME FilterBar date state (from/to), so the list below narrows to that day;
// the page owns the filter state and passes it in as props.
//
// Determinism (cacheComponents): this component only renders behind the
// page's hydration guard, so `today` is always a real client-side date
// string by the time we get it. There is no Date.now()/new Date() anywhere
// in this file - month lengths, weekday offsets and the month label are pure
// arithmetic/lookups, so a prerender can never disagree with the client.
//
// Dark mode: cell intensity is an inline rgba(79, 70, 229, alpha) tint
// (indigo-600's RGB). globals.css remaps utility classes, not inline styles,
// so the tint reads correctly in BOTH themes; every slate/white utility used
// for the card chrome is covered by the dark-mode remaps.

import { useMemo } from 'react'
import type { SessionRecord } from '@/lib/types'
import { formatMinutes } from '@/lib/format'

// ---- local inline SVG icons (same pattern as Icons.tsx; chevrons only live here) ----

interface IconProps {
  className?: string
}

function ChevronLeftIcon({ className = 'h-4 w-4' }: IconProps) {
  return (
    <svg
      className={className}
      fill="none"
      viewBox="0 0 24 24"
      strokeWidth={2}
      stroke="currentColor"
      aria-hidden="true"
    >
      <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 19.5 8.25 12l7.5-7.5" />
    </svg>
  )
}

function ChevronRightIcon({ className = 'h-4 w-4' }: IconProps) {
  return (
    <svg
      className={className}
      fill="none"
      viewBox="0 0 24 24"
      strokeWidth={2}
      stroke="currentColor"
      aria-hidden="true"
    >
      <path strokeLinecap="round" strokeLinejoin="round" d="m8.25 4.5 7.5 7.5-7.5 7.5" />
    </svg>
  )
}

// ---- pure calendar math (no Date object, no clock) ----

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const

const MONTH_LENGTHS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31] as const

/** Split a 'YYYY-MM' key into numeric parts (month 1-based). */
function monthParts(month: string): { year: number; month: number } {
  const [year, m] = month.split('-').map(Number)
  return { year, month: m }
}

function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0
}

/** Days in a month key: '2025-02' -> 28, '2024-02' -> 29. Pure lookup. */
function daysInMonthKey(month: string): number {
  const { year, month: m } = monthParts(month)
  return m === 2 && isLeapYear(year) ? 29 : MONTH_LENGTHS[m - 1]
}

/**
 * Days since 1970-01-01 for a civil date (Howard Hinnant's algorithm).
 * Pure integer math - no Date object, no timezone, no clock.
 */
function daysFromCivil(year: number, month: number, day: number): number {
  const y = year - (month <= 2 ? 1 : 0)
  const era = Math.floor(y / 400)
  const yoe = y - era * 400
  const doy = Math.floor((153 * (month + (month > 2 ? -3 : 9)) + 2) / 5) + day - 1
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy
  return era * 146097 + doe - 719468
}

/** Day-of-week index, 0 = Monday .. 6 = Sunday, so grid weeks start on Monday. */
function mondayIndexOf(year: number, month: number, day: number): number {
  // 1970-01-01 was a Thursday, which is index 3 in a Monday-first week.
  return (((daysFromCivil(year, month, day) + 3) % 7) + 7) % 7
}

/** '2025-05' -> 'May 2025' (name lookup, not toLocaleDateString - deterministic). */
function monthKeyLabel(month: string): string {
  const { year, month: m } = monthParts(month)
  return `${MONTH_NAMES[m - 1]} ${year}`
}

/** 'YYYY-MM' shifted by whole months, zero-padding preserved. Pure arithmetic. */
function shiftMonth(month: string, delta: number): string {
  const { year, month: m } = monthParts(month)
  const total = year * 12 + (m - 1) + delta
  const nextYear = Math.floor(total / 12)
  const nextMonth = (((total % 12) + 12) % 12) + 1
  return `${nextYear}-${String(nextMonth).padStart(2, '0')}`
}

/**
 * Tint alpha for one day's minutes. The spec's anchors connected with
 * straight lines, so the ramp is continuous and hits every point exactly:
 *   0 -> no tint, 15m -> 0.08, 60m -> 0.18, 120m+ -> 0.32
 * Applied as inline rgba(79, 70, 229, alpha) - indigo-600's RGB - because
 * dark mode remaps utility classes but not inline styles.
 */
function intensityAlpha(minutes: number): number {
  if (minutes <= 0) return 0
  if (minutes <= 15) return (minutes / 15) * 0.08
  if (minutes <= 60) return 0.08 + ((minutes - 15) / 45) * 0.1
  if (minutes <= 120) return 0.18 + ((minutes - 60) / 60) * 0.14
  return 0.32
}

// ---- the component ----

export interface StudyCalendarProps {
  /** All saved sessions (the page passes the unfiltered record list). */
  records: SessionRecord[]
  /** Local 'YYYY-MM-DD' from the provider - only real after hydration. */
  today: string
  /** 'YYYY-MM' month on display; the page owns this state. */
  month: string
  onMonthChange: (month: string) => void
  /** The single day the active date filter pins (from === to), or ''. */
  selectedDate: string
  /** Pin the date filter to one day (the page owns the FilterBar state). */
  onSelectDay: (date: string) => void
}

export function StudyCalendar({
  records,
  today,
  month,
  onMonthChange,
  selectedDate,
  onSelectDay,
}: StudyCalendarProps) {
  // Total minutes per calendar day - recomputed from the records alone.
  const minutesByDate = useMemo(() => {
    const map = new Map<string, number>()
    for (const r of records) {
      map.set(r.date, (map.get(r.date) ?? 0) + r.minutes)
    }
    return map
  }, [records])

  // Month totals for the summary line ("Studied ... across N days").
  const monthStats = useMemo(() => {
    let totalMinutes = 0
    const activeDays = new Set<string>()
    for (const [date, minutes] of minutesByDate) {
      if (!date.startsWith(month)) continue
      totalMinutes += minutes
      activeDays.add(date)
    }
    return { totalMinutes, activeDays: activeDays.size }
  }, [minutesByDate, month])

  const { year, month: monthNumber } = monthParts(month)
  const dayCount = daysInMonthKey(month)
  const leadBlanks = mondayIndexOf(year, monthNumber, 1)
  const todayMonth = today.slice(0, 7)
  // Clamp: never navigate to a month after the current one ('YYYY-MM'
  // compares correctly as a plain string).
  const nextDisabled = month >= todayMonth

  const cells = useMemo(() => {
    const out: { date: string; day: number }[] = []
    for (let day = 1; day <= dayCount; day++) {
      out.push({ date: `${month}-${String(day).padStart(2, '0')}`, day })
    }
    return out
  }, [dayCount, month])

  return (
    <section
      aria-label="Month in view calendar"
      className="rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200 sm:p-5"
    >
      {/* month header: label + prev/next (secondary style, small) */}
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">Month in view</h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Click a day to show only that day&apos;s sessions below.
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onMonthChange(shiftMonth(month, -1))}
            aria-label={`Previous month, ${monthKeyLabel(shiftMonth(month, -1))}`}
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 transition-colors hover:bg-slate-50"
          >
            <ChevronLeftIcon />
          </button>
          <span
            className="min-w-32 text-center text-sm font-semibold text-slate-900 tabular-nums"
            aria-live="polite"
          >
            {monthKeyLabel(month)}
          </span>
          <button
            type="button"
            onClick={() => {
              if (!nextDisabled) onMonthChange(shiftMonth(month, 1))
            }}
            disabled={nextDisabled}
            aria-label={`Next month, ${monthKeyLabel(shiftMonth(month, 1))}`}
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ChevronRightIcon />
          </button>
        </div>
      </div>

      {/* weekday headers - Monday first */}
      <div className="mt-3 grid grid-cols-7 gap-1 sm:gap-1.5" aria-hidden="true">
        {WEEKDAYS.map((weekday) => (
          <span key={weekday} className="pb-1 text-center text-xs uppercase text-slate-500">
            {weekday}
          </span>
        ))}
      </div>

      {/* the grid: leading blanks before the 1st, then one cell per day */}
      <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
        {Array.from({ length: leadBlanks }, (_, i) => (
          <div key={`blank-${i}`} aria-hidden="true" className="min-h-16" />
        ))}
        {cells.map((cell) => {
          const minutes = minutesByDate.get(cell.date) ?? 0
          const isToday = cell.date === today
          const isSelected = cell.date === selectedDate
          const isFuture = cell.date > today

          // Ring precedence: selected day > today > subtle hover affordance.
          let ring = ''
          if (isSelected) ring = isToday ? 'ring-2 ring-indigo-600' : 'ring-1 ring-indigo-600'
          else if (isToday) ring = 'ring-2 ring-indigo-500'
          else if (!isFuture) ring = 'hover:ring-1 hover:ring-slate-300'

          // Intensity tint: inline style only (see the file header note).
          const alpha = Math.round(intensityAlpha(minutes) * 1000) / 1000
          const tint =
            minutes > 0 ? { backgroundColor: `rgba(79, 70, 229, ${alpha})` } : undefined

          const dayNumberClass = `text-xs ${isFuture ? 'text-slate-300' : 'text-slate-600'}`
          // Minutes label: bold when studied; muted "0m" on past days, fully
          // muted on future days (the whole future cell reads as inert).
          const minutesClass = `mt-auto text-sm ${
            minutes > 0
              ? 'font-semibold text-slate-900'
              : isFuture
                ? 'text-slate-300'
                : 'text-slate-400'
          }`
          const tooltip = `${isToday ? 'Today - ' : ''}${cell.date}: ${
            minutes > 0 ? formatMinutes(minutes) : 'no study logged'
          }`

          // Days after today: no tint, not clickable.
          if (isFuture) {
            return (
              <div
                key={cell.date}
                title={tooltip}
                className="flex min-h-16 flex-col rounded-lg px-1.5 py-1 text-left"
              >
                <span className={dayNumberClass}>{cell.day}</span>
                <span className={minutesClass}>{formatMinutes(minutes)}</span>
              </div>
            )
          }

          return (
            <button
              key={cell.date}
              type="button"
              onClick={() => onSelectDay(cell.date)}
              title={tooltip}
              aria-pressed={isSelected}
              aria-label={`${tooltip} - ${
                isSelected
                  ? 'selected, click to clear the day filter'
                  : 'filter the list to this day'
              }`}
              className={`flex min-h-16 cursor-pointer flex-col rounded-lg px-1.5 py-1 text-left transition-colors hover:bg-slate-100 ${ring}`}
              style={tint}
            >
              <span className={dayNumberClass}>{cell.day}</span>
              <span className={minutesClass}>{formatMinutes(minutes)}</span>
            </button>
          )
        })}
      </div>

      {/* summary line under the grid */}
      <p className="mt-3 text-xs text-slate-500 tabular-nums">
        {monthStats.activeDays > 0
          ? `Studied ${formatMinutes(monthStats.totalMinutes)} across ${monthStats.activeDays} ${
              monthStats.activeDays === 1 ? 'day' : 'days'
            } this month.`
          : 'No sessions logged this month yet.'}
      </p>
    </section>
  )
}
