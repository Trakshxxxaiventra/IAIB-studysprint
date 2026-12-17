'use client'

// CoachPanel (bonus tier + Pro): the INSTANT rule-based quick tips that
// render with the dashboard. The full conversational LLM coach (GLM) lives
// on /coach; this panel stays deterministic and offline-friendly - if the
// request fails (e.g. airplane mode), the core is untouched and the panel
// says so, exactly as before.

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import type { CoachSuggestion, CoachSummary } from '@/lib/coach'
import { SparkleIcon } from './Icons'
import { useStudy } from './StudyProvider'

export function CoachPanel() {
  const { dashboard, hydrated } = useStudy()
  const [suggestions, setSuggestions] = useState<CoachSuggestion[] | null>(null)
  const [status, setStatus] = useState<'idle' | 'loading' | 'error'>('idle')
  const debounce = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    if (!hydrated) return
    if (debounce.current) clearTimeout(debounce.current)
    debounce.current = setTimeout(async () => {
      setStatus('loading')
      try {
        const summary: CoachSummary = {
          weakestSubject: dashboard.weakestSubject,
          neglectList: dashboard.neglectList,
          remainingMinutes: dashboard.remainingMinutes,
          goalReached: dashboard.goalReached,
          daysToExam: dashboard.daysToExam,
          goalHours: dashboard.goalHours,
        }
        const response = await fetch('/api/coach', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(summary),
        })
        if (!response.ok) throw new Error('coach unavailable')
        const body = (await response.json()) as { suggestions: CoachSuggestion[] }
        setSuggestions(body.suggestions)
        setStatus('idle')
      } catch {
        setStatus('error')
      }
    }, 250)
    return () => {
      if (debounce.current) clearTimeout(debounce.current)
    }
  }, [
    hydrated,
    dashboard.weakestSubject,
    dashboard.neglectList,
    dashboard.remainingMinutes,
    dashboard.goalReached,
    dashboard.daysToExam,
    dashboard.goalHours,
  ])

  return (
    <section className="rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200 sm:p-5">
      <div className="mb-2 flex items-center gap-2">
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
          <SparkleIcon className="h-5 w-5" />
        </span>
        <div>
          <h3 className="text-sm font-semibold text-slate-900">Coach quick tips</h3>
          <p className="text-xs text-slate-500">
            Instant rule-based tips from your dashboard data -{" "}
            <Link href="/coach" className="font-medium text-indigo-600 underline underline-offset-2 hover:text-indigo-700">
              open the full AI chat
            </Link>
          </p>
        </div>
      </div>

      {status === 'loading' && suggestions === null && (
        <p className="mt-2 text-sm text-slate-500">Thinking about your week...</p>
      )}

      {status === 'error' && (
        <p className="mt-2 text-sm text-slate-500">
          The coach could not be reached (you may be offline) - every other feature works
          without it.
        </p>
      )}

      {suggestions && suggestions.length > 0 && (
        <ul className="mt-2 space-y-2">
          {suggestions.map((s) => (
            <li
              key={s.text}
              className="flex items-start gap-2 rounded-lg bg-indigo-50/60 p-3 text-sm leading-relaxed text-slate-700"
            >
              <span aria-hidden="true" className="mt-0.5 text-indigo-500">
                ▸
              </span>
              {s.text}
            </li>
          ))}
        </ul>
      )}

      {suggestions && suggestions.length === 0 && status !== 'error' && (
        <p className="mt-2 text-sm text-slate-500">
          Log a few sessions and the coach will have something to say.
        </p>
      )}
    </section>
  )
}
