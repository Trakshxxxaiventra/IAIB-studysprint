'use client'

// Dashboard (blueprint Section 8.6): alert area FIRST (so F6 is unmissable),
// then the four required surfaces, then the quick-add form and the bonus tier
// (coach, exam countdown, streak). Single-column on phones, 2 columns from md.

import { useEffect, useState } from 'react'
import { useStudy } from '@/components/StudyProvider'
import { AlertArea } from '@/components/AlertArea'
import { StatCard } from '@/components/StatCard'
import { SubjectChart } from '@/components/SubjectChart'
import { ProgressBar } from '@/components/ProgressBar'
import { SessionForm } from '@/components/SessionForm'
import { CoachPanel } from '@/components/CoachPanel'
import { ExamCountdown, StreakBadge } from '@/components/Badges'
import { BadgeStrip, DueCardsChip, LevelCard } from '@/components/Gamification'
import { QuestPanel } from '@/components/QuestPanel'
import { BellIcon, ChartIcon, BoltIcon } from '@/components/Icons'
import { formatMinutes } from '@/lib/format'

export default function DashboardPage() {
  const { dashboard, hydrated, data, levelInfo, badges, dueCards } = useStudy()
  const [justAdded, setJustAdded] = useState(false)

  useEffect(() => {
    if (!justAdded) return
    const timer = setTimeout(() => setJustAdded(false), 2500)
    return () => clearTimeout(timer)
  }, [justAdded])

  if (!hydrated) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <p className="text-sm text-slate-500">Loading your study data...</p>
      </div>
    )
  }

  const totalHoursLabel = formatMinutes(dashboard.weekTotalMinutes)
  const inWindow = data.records.length > 0 && dashboard.perSubject.length === 0

  return (
    <div className="space-y-4">
      <div className="hidden md:block">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
          Dashboard
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          The last 7 days, always including today - computed live from every saved session.
        </p>
      </div>

      {/* F6: alerts live at the top and update the moment data changes */}
      <AlertArea alerts={dashboard.alerts} />

      {/* Pro tier: level, badges and the flashcard queue nudge */}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <LevelCard levelInfo={levelInfo} />
        <DueCardsChip count={dueCards.length} />
        {dueCards.length === 0 && <BadgeStrip badges={badges} />}
      </div>

      {/* Pro tier: the three daily quests, derived live */}
      <QuestPanel />

      {/* Bonus badges - small, amber, never in the way */}
      {(dashboard.streakDays >= 1 || dashboard.daysToExam !== null) && (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <StreakBadge days={dashboard.streakDays} />
          {dashboard.daysToExam !== null && <ExamCountdown days={dashboard.daysToExam} />}
        </div>
      )}

      {/* The four required surfaces (Section 3.3) */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:col-span-2">
          <StatCard
            icon={<ChartIcon className="h-5 w-5" />}
            label="Studied in last 7 days"
            value={totalHoursLabel}
            sub={
              inWindow
                ? 'Nothing in the window yet - older sessions do not count'
                : 'Rolling window: today and the 6 days before it'
            }
          />
          <StatCard
            icon={<BellIcon className="h-5 w-5" />}
            label="Weakest subject (lowest confidence)"
            tone="rose"
            value={dashboard.weakestSubject ? dashboard.weakestSubject.subject : '—'}
            sub={
              dashboard.weakestSubject
                ? `Confidence ${dashboard.weakestSubject.confidence} of 5 this week`
                : 'Log at least one session to see your weakest subject'
            }
          />
        </div>

        <SubjectChart stats={dashboard.perSubject} profiles={data.subjects} />

        <div className="space-y-4">
          <ProgressBar
            totalMinutes={dashboard.weekTotalMinutes}
            goalHours={dashboard.goalHours}
            goalReached={dashboard.goalReached}
          />
          <CoachPanel />
        </div>
      </div>

      {/* Full badge strip - earned badges first, locked ones greyed out */}
      <BadgeStrip badges={badges} />

      {/* Quick add - the same SessionForm used by History, add mode only */}
      <div id="quick-add">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-lg font-semibold text-slate-900">
            <BoltIcon className="h-5 w-5 text-indigo-600" />
            Quick add
          </h2>
          {justAdded && (
            <span
              role="status"
              className="rounded-full bg-emerald-50 px-3 py-1 text-sm font-medium text-emerald-700"
            >
              Session added - totals, chart, progress and alerts just moved
            </span>
          )}
        </div>
        <SessionForm mode="add" onSaved={() => setJustAdded(true)} />
      </div>
    </div>
  )
}
