'use client'

// GoalSetter (blueprint F5): the user sets a weekly study-hours goal; it is
// validated against the same 1-168 rule everywhere and persisted like any
// other setting. Sits inline on the dashboard and mirrors in Settings.

import { useState } from 'react'
import { useStudy } from './StudyProvider'

export function GoalSetter() {
  const { data, setWeeklyGoalHours } = useStudy()
  const [value, setValue] = useState(String(data.settings.weeklyGoalHours))
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)

  // Keep the input in sync when the goal changes elsewhere (e.g. after a
  // restore) - the React-recommended "adjust state when a prop changes"
  // pattern, not an effect.
  const [syncedGoal, setSyncedGoal] = useState(data.settings.weeklyGoalHours)
  if (data.settings.weeklyGoalHours !== syncedGoal) {
    setSyncedGoal(data.settings.weeklyGoalHours)
    setValue(String(data.settings.weeklyGoalHours))
  }

  function save() {
    const parsed = Number(value)
    const result = setWeeklyGoalHours(parsed)
    if (!result.ok) {
      setError(result.error ?? 'Set a weekly goal between 1 and 168 hours.')
      setSaved(false)
      return
    }
    setError(null)
    setSaved(true)
    setTimeout(() => setSaved(false), 2500)
  }

  return (
    <div className="rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
      <label htmlFor="weekly-goal" className="block text-sm font-medium text-slate-700">
        Weekly study goal (hours)
      </label>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <input
          id="weekly-goal"
          type="number"
          min={1}
          max={168}
          step={1}
          inputMode="numeric"
          value={value}
          onChange={(e) => {
            setValue(e.target.value)
            setError(null)
          }}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? 'weekly-goal-error' : undefined}
          className={`min-h-11 w-24 rounded-lg border px-3 text-base tabular-nums ${
            error ? 'border-rose-400 bg-rose-50' : 'border-slate-300 bg-white'
          }`}
        />
        <button
          type="button"
          onClick={save}
          className="min-h-11 rounded-lg bg-indigo-600 px-4 text-sm font-semibold text-white transition-colors hover:bg-indigo-700"
        >
          Set goal
        </button>
        {saved && (
          <span className="text-sm font-medium text-emerald-600" role="status">
            Goal saved
          </span>
        )}
      </div>
      {error && (
        <p id="weekly-goal-error" className="mt-1 text-sm text-rose-600">
          {error}
        </p>
      )}
      <p className="mt-2 text-xs text-slate-500">
        Between 1 and 168 hours (168 = every hour of the week).
      </p>
    </div>
  )
}
