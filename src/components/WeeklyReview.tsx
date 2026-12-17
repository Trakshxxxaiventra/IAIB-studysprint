'use client'

// WeeklyReview (Wave 3): the AI "weekly review" card on the Insights page. One
// tap asks the LLM (through /api/coach/review) to sum up THIS student's week
// from the same recomputed numbers the dashboard shows - and if the server is
// unreachable, the deterministic rule table in lib/review.ts writes the review
// locally instead, clearly labeled. The review persists under its own
// localStorage satellite key: it is disposable coaching material, NOT study
// data, so it never rides inside the StudyData snapshot or a backup.

import { useEffect, useMemo, useState } from 'react'
import { useStudy } from './StudyProvider'
import { SparkleIcon } from './Icons'
import type { CoachSummary } from '@/lib/coach'
import { addDays, isInRollingWeek } from '@/lib/week'
import {
  buildRuleReview,
  loadReview,
  normalizeReview,
  saveReview,
  type ReviewSignals,
  type WeeklyReview,
} from '@/lib/review'

/**
 * The stored-review stamp. It formats the STORED createdAt string (never the
 * current time) with a pinned locale, so the value is deterministic - and the
 * review itself only exists after the client-side load effect, so the
 * prerender never sees this path at all.
 */
function formatReviewStamp(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(d)
}

export function WeeklyReview() {
  const { hydrated, data, today, dashboard, dueCards, levelInfo } = useStudy()
  const [review, setReview] = useState<WeeklyReview | null>(null)
  const [loading, setLoading] = useState(false)

  // Load the stored review once hydrated. Deferred one tick like the coach
  // page's plan load: an async callback, not a synchronous effect write -
  // and never localStorage during render.
  useEffect(() => {
    if (!hydrated) return
    const timer = setTimeout(() => setReview(loadReview()), 0)
    return () => clearTimeout(timer)
  }, [hydrated])

  // Everything the AI (and the offline rule table) writes from: the same
  // CoachSummary the coach chat sends, plus the raw week numbers. Computed
  // from data.records + dashboard directly - never from lib/insights.ts.
  const signals: ReviewSignals | null = useMemo(() => {
    if (!hydrated || !today) return null

    // Last week = the rolling week anchored 7 days back ([today-13, today-7]):
    // the 7 days immediately before the current window.
    const lastWeekMinutes = data.records
      .filter((r) => isInRollingWeek(r.date, addDays(today, -7)) && !isInRollingWeek(r.date, today))
      .reduce((sum, r) => sum + r.minutes, 0)

    // Per-day minutes inside the current rolling week: best day (ties ->
    // earliest date) and the count of distinct active days.
    const byDay = new Map<string, number>()
    for (const r of data.records) {
      if (!isInRollingWeek(r.date, today)) continue
      byDay.set(r.date, (byDay.get(r.date) ?? 0) + r.minutes)
    }
    let bestDayDate: string | null = null
    let bestDayMinutes: number | null = null
    let daysStudiedThisWeek = 0
    for (const [date, minutes] of byDay) {
      if (minutes > 0) daysStudiedThisWeek += 1
      if (
        bestDayMinutes === null ||
        minutes > bestDayMinutes ||
        (minutes === bestDayMinutes && bestDayDate !== null && date < bestDayDate)
      ) {
        bestDayDate = date
        bestDayMinutes = minutes
      }
    }

    // Top subject: dashboard.perSubject is already sorted minutes-desc.
    const top = dashboard.perSubject[0] ?? null

    const summary: CoachSummary = {
      weakestSubject: dashboard.weakestSubject,
      neglectList: dashboard.neglectList,
      remainingMinutes: dashboard.remainingMinutes,
      goalReached: dashboard.goalReached,
      daysToExam: dashboard.daysToExam,
      goalHours: dashboard.goalHours,
      // Pro signals ride along in the same summary shape (mirrors the coach page).
      streakDays: dashboard.streakDays,
      level: levelInfo.level,
      levelName: levelInfo.name,
      dueCards: dueCards.length,
      totalCards: data.flashcards.length,
      totalReviews: data.reviews.length,
    }

    return {
      summary,
      thisWeekMinutes: dashboard.weekTotalMinutes,
      lastWeekMinutes,
      daysStudiedThisWeek,
      bestDayDate,
      bestDayMinutes,
      topSubjectName: top ? top.subject : null,
      topSubjectMinutes: top ? top.minutes : 0,
    }
  }, [hydrated, today, data.records, data.flashcards, data.reviews, dashboard, dueCards, levelInfo])

  /** Ask the AI route; null whenever anything at all goes wrong. */
  async function fetchAiReview(current: ReviewSignals): Promise<WeeklyReview | null> {
    try {
      const response = await fetch('/api/coach/review', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        // The timestamp is captured in the handler, never during render.
        body: JSON.stringify({ signals: current, todayISO: new Date().toISOString() }),
      })
      if (!response.ok) return null
      const body = (await response.json()) as { ok: boolean; review?: WeeklyReview }
      if (!body.ok) return null
      // The server already normalized; the second pass guarantees nothing
      // malformed can ever reach state or storage.
      return body.review ? normalizeReview(body.review) : null
    } catch {
      return null
    }
  }

  async function generate() {
    if (loading || !signals) return
    setLoading(true)
    const ai = await fetchAiReview(signals)
    // Offline or provider down: the deterministic rule table writes the
    // review locally. The fallback IS the resilience - no error toast, the
    // meta line on screen says exactly what happened.
    const produced: WeeklyReview =
      ai ?? {
        createdAt: new Date().toISOString(),
        text: buildRuleReview(signals),
        source: 'rules',
      }
    saveReview(produced)
    setReview(produced)
    setLoading(false)
  }

  const stamp = review ? formatReviewStamp(review.createdAt) : ''

  return (
    <section className="rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200 sm:p-5 print:hidden">
      <div className="flex items-center gap-2">
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
          <SparkleIcon className="h-5 w-5" />
        </span>
        <div>
          <h3 className="text-sm font-semibold text-slate-900">Weekly review</h3>
          <p className="text-xs text-slate-500">
            The AI coach sums up your week from your real numbers - and the rule table covers it
            offline.
          </p>
        </div>
      </div>

      {review && (
        <div className="mt-3" aria-live="polite">
          <p className="whitespace-pre-line text-sm leading-relaxed text-slate-700">{review.text}</p>
          <p className="mt-2 text-xs text-slate-400">
            {review.source === 'ai' ? 'Written by the AI coach' : 'rule-based summary (offline)'}
            {stamp ? ` · ${stamp}` : ''}
          </p>
        </div>
      )}

      <button
        type="button"
        onClick={() => void generate()}
        disabled={loading || !signals}
        className={
          review
            ? 'mt-3 min-h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50'
            : 'mt-3 min-h-11 rounded-lg bg-indigo-600 px-5 text-sm font-semibold text-white transition-colors hover:bg-indigo-700 disabled:opacity-60'
        }
      >
        {loading
          ? review
            ? 'Rewriting...'
            : 'Writing...'
          : review
            ? 'Rewrite review'
            : 'Write my weekly review'}
      </button>
    </section>
  )
}
