'use client'

// EmptyState + DemoDataButton (blueprint F2): first-time visitors see a
// designed panel that explains the app and invites the first log. The demo
// button sits beside it so a judge can populate a full dashboard in one tap.

import { useState } from 'react'
import { useStudy } from './StudyProvider'
import { BoltIcon, ChartIcon, ListIcon } from './Icons'

export function DemoDataButton({ label = 'Load demo data' }: { label?: string }) {
  const { loadDemoData, data, hydrated } = useStudy()
  const [confirming, setConfirming] = useState(false)
  const hasData = hydrated && data.records.length > 0

  if (hasData && !confirming) {
    return (
      <button
        type="button"
        onClick={() => setConfirming(true)}
        className="min-h-11 rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50"
      >
        {label}
      </button>
    )
  }

  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <button
        type="button"
        onClick={() => {
          loadDemoData()
          setConfirming(false)
        }}
        className="min-h-11 rounded-lg bg-indigo-600 px-4 text-sm font-semibold text-white transition-colors hover:bg-indigo-700"
      >
        {hasData ? 'Replace my data with demo data' : label}
      </button>
      {hasData && (
        <>
          <button
            type="button"
            onClick={() => setConfirming(false)}
            className="min-h-11 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50"
          >
            Keep my data
          </button>
          <span className="text-xs text-slate-500">Demo data is fictional and replaces your sessions.</span>
        </>
      )}
    </span>
  )
}

export function EmptyState() {
  return (
    <div className="rounded-xl border-2 border-dashed border-slate-300 bg-white p-6 text-center sm:p-10">
      <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-indigo-100 text-indigo-600">
        <BoltIcon className="h-6 w-6" />
      </span>
      <h2 className="mt-4 text-xl font-semibold text-slate-900">Welcome to StudySprint</h2>
      <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-slate-600">
        Log what you study - date, subject, minutes and how confident you feel - and StudySprint
        turns your sessions into a 7-day dashboard, a per-subject chart, your weakest subject,
        weekly-goal progress and smart reminders. Everything is saved in your browser: no login,
        no account, and your data survives refreshes and restarts.
      </p>
      <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
        <DemoDataButton />
        <span className="text-xs text-slate-400">or add your first session below</span>
      </div>
      <div className="mt-6 grid grid-cols-1 gap-2 text-left sm:grid-cols-3">
        {[
          { Icon: ListIcon, text: 'History stays saved in this browser' },
          { Icon: ChartIcon, text: 'See time per subject at a glance' },
          { Icon: BoltIcon, text: 'Smart alerts keep weak subjects on your radar' },
        ].map(({ Icon, text }) => (
          <p key={text} className="flex items-center gap-2 rounded-lg bg-slate-50 p-3 text-xs text-slate-600">
            <Icon className="h-4 w-4 shrink-0 text-indigo-500" />
            {text}
          </p>
        ))}
      </div>
    </div>
  )
}

/** Empty filtered result - one-click reset restores the full list (F4). */
export function NoResults({ onReset }: { onReset: () => void }) {
  return (
    <div className="rounded-xl bg-white p-8 text-center shadow-sm ring-1 ring-slate-200">
      <p className="text-base font-medium text-slate-700">No records match your filters.</p>
      <button
        type="button"
        onClick={onReset}
        className="mt-4 min-h-11 rounded-lg bg-indigo-600 px-4 text-sm font-semibold text-white transition-colors hover:bg-indigo-700"
      >
        Show all sessions
      </button>
    </div>
  )
}
