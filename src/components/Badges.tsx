'use client'

// StreakBadge + ExamCountdown (blueprint B2/B3, bonus tier): single small
// badges on the dashboard. Amber accent, never in the way.

import { CalendarIcon, FlameIcon } from './Icons'

export function StreakBadge({ days }: { days: number }) {
  if (days < 1) return null
  return (
    <div className="flex items-center gap-2 rounded-xl bg-white p-3 shadow-sm ring-1 ring-slate-200">
      <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-50 text-amber-600">
        <FlameIcon className="h-5 w-5" />
      </span>
      <div className="leading-tight">
        <p className="text-lg font-semibold text-slate-900 tabular-nums">{days}-day streak</p>
        <p className="text-xs text-slate-500">
          {days === 1 ? 'A good start - log again tomorrow!' : 'Days in a row with at least one session'}
        </p>
      </div>
    </div>
  )
}

export function ExamCountdown({ days }: { days: number }) {
  return (
    <div className="flex items-center gap-2 rounded-xl bg-white p-3 shadow-sm ring-1 ring-slate-200">
      <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-50 text-amber-600">
        <CalendarIcon className="h-5 w-5" />
      </span>
      <div className="leading-tight">
        <p className="text-lg font-semibold text-slate-900 tabular-nums">
          {days === 0 ? 'Exam today!' : `${days} ${days === 1 ? 'day' : 'days'} to your exam`}
        </p>
        <p className="text-xs text-slate-500">Set or change the date in Settings</p>
      </div>
    </div>
  )
}
