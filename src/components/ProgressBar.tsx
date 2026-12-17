'use client'

// ProgressBar (blueprint F5 + 7.1): the goal progress bar reads "X of Y hours",
// fills smoothly, and never lies: at 100% it switches to a done state; above
// 100% the bar caps while the alert area celebrates the overshoot.

import { formatProgressLabel } from '@/lib/format'
import { TargetIcon } from './Icons'

interface ProgressBarProps {
  totalMinutes: number
  goalHours: number
  goalReached: boolean
}

export function ProgressBar({ totalMinutes, goalHours, goalReached }: ProgressBarProps) {
  const cappedPercent = Math.min(
    100,
    goalHours > 0 ? Math.round((totalMinutes / (goalHours * 60)) * 100) : 0
  )
  const label = formatProgressLabel(totalMinutes, goalHours)

  return (
    <section className="rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200 sm:p-5">
      <div className="mb-3 flex items-center gap-2">
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
          <TargetIcon className="h-5 w-5" />
        </span>
        <h3 className="text-sm font-semibold text-slate-900">Weekly goal progress</h3>
      </div>

      <div className="flex items-baseline justify-between gap-2">
        <p className="text-lg font-semibold text-slate-900 tabular-nums">
          {label}
        </p>
        <p
          className={`text-sm font-semibold tabular-nums ${
            goalReached ? 'text-emerald-600' : 'text-slate-500'
          }`}
        >
          {cappedPercent}%
        </p>
      </div>

      <div
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={cappedPercent}
        aria-label={label}
        className="mt-3 h-3 w-full overflow-hidden rounded-full bg-slate-100"
      >
        <div
          className={`h-full rounded-full transition-[width] duration-500 ease-out ${
            goalReached ? 'bg-emerald-500' : 'bg-indigo-600'
          }`}
          style={{ width: `${cappedPercent}%` }}
        />
      </div>

      <p className="mt-2 text-xs text-slate-500">
        {goalReached
          ? 'Weekly target reached - great work! Anything extra is a bonus.'
          : `The week rolls with you: the last 7 days, always including today.`}
      </p>
    </section>
  )
}
