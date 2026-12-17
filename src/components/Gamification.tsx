'use client'

// Gamification surfaces (Pro tier): the level card + badge collection shown on
// the Dashboard and the full grid on Insights. Pure presentation over
// levelInfo / badges from the provider - recompute-always, never stored.

import { TrophyIcon, FlameIcon, CardsIcon } from './Icons'
import type { BadgeDef } from '@/lib/badges'
import type { LevelInfo } from '@/lib/gamification'
import Link from 'next/link'

/** The compact XP / level card for the dashboard. */
export function LevelCard({ levelInfo }: { levelInfo: LevelInfo }) {
  const { level, name, xp, xpToNext, progressPercent } = levelInfo
  return (
    <div className="rounded-xl bg-white p-3 shadow-sm ring-1 ring-slate-200">
      <div className="flex items-center gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
          <TrophyIcon className="h-6 w-6" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline justify-between gap-x-2">
            <p className="text-sm font-semibold text-slate-900">
              Level {level} · {name}
            </p>
            <p className="text-xs text-slate-500 tabular-nums">
              {xp} XP{xpToNext !== null ? ` · ${xpToNext} to next level` : ' · max level'}
            </p>
          </div>
          {/* the level progress bar */}
          <div
            className="mt-1.5 h-2.5 w-full overflow-hidden rounded-full bg-slate-100"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progressPercent}
            aria-label={`Level progress: ${progressPercent}%`}
          >
            <div
              className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-violet-500 transition-[width] duration-500"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
          <p className="mt-1 text-[10px] text-slate-400">
            1 XP per 5 minutes studied · 2 XP per flashcard review
          </p>
        </div>
      </div>
    </div>
  )
}

/** The scrollable strip of earned badges for the dashboard. */
export function BadgeStrip({ badges }: { badges: BadgeDef[] }) {
  const earned = badges.filter((b) => b.earned)
  const total = badges.length
  return (
    <div className="rounded-xl bg-white p-3 shadow-sm ring-1 ring-slate-200">
      <div className="flex items-center justify-between">
        <p className="text-sm font-semibold text-slate-900">
          Badges{' '}
          <span className="font-normal text-slate-500">
            {earned.length}/{total}
          </span>
        </p>
        <Link
          href="/insights"
          className="text-xs font-medium text-indigo-600 hover:text-indigo-700"
        >
          View all
        </Link>
      </div>
      {earned.length === 0 ? (
        <p className="mt-1.5 text-xs text-slate-500">
          Log a session or review a card to earn your first badge.
        </p>
      ) : (
        <ul className="mt-2 flex gap-2 overflow-x-auto pb-1">
          {earned.map((b) => (
            <li
              key={b.id}
              title={b.description}
              className="flex shrink-0 flex-col items-center gap-1 rounded-lg bg-amber-50 px-2.5 py-1.5"
            >
              <span className="text-lg leading-none" aria-hidden="true">
                🏅
              </span>
              <span className="text-[10px] font-semibold text-amber-700">{b.name}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/** The full badge grid for the Insights page. */
export function BadgeGrid({ badges }: { badges: BadgeDef[] }) {
  return (
    <section className="rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200 sm:p-5">
      <h3 className="text-sm font-semibold text-slate-900">
        Badge collection{' '}
        <span className="font-normal text-slate-500">
          ({badges.filter((b) => b.earned).length}/{badges.length} earned)
        </span>
      </h3>
      <ul className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
        {badges.map((b) => (
          <li
            key={b.id}
            className={`rounded-lg border p-2.5 ${
              b.earned
                ? 'border-amber-200 bg-amber-50'
                : 'border-slate-200 bg-white opacity-55 grayscale'
            }`}
            title={b.description}
          >
            <p className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
              <span aria-hidden="true">{b.earned ? '🏅' : '🔒'}</span>
              {b.name}
            </p>
            <p className="mt-0.5 text-[11px] leading-snug text-slate-500">{b.description}</p>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** A one-line nudge when flashcards are due - shown on the dashboard. */
export function DueCardsChip({ count }: { count: number }) {
  if (count <= 0) return null
  return (
    <Link
      href="/cards"
      className="flex items-center justify-between gap-2 rounded-xl bg-indigo-600 p-3 text-white shadow-sm transition-colors hover:bg-indigo-700"
    >
      <span className="flex items-center gap-2">
        <CardsIcon className="h-5 w-5" />
        <span className="text-sm font-semibold">
          {count} {count === 1 ? 'flashcard is' : 'flashcards are'} due
        </span>
      </span>
      <span className="text-xs font-medium underline underline-offset-2">Review now</span>
    </Link>
  )
}

/** Streak + level combined nudge used at the top of the dashboard. */
export function StreakLevelChip({ days, level, name }: { days: number; level: number; name: string }) {
  if (days < 1) return null
  return (
    <div className="flex items-center gap-2 rounded-xl bg-white p-3 shadow-sm ring-1 ring-slate-200">
      <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-50 text-amber-600">
        <FlameIcon className="h-5 w-5" />
      </span>
      <p className="text-sm font-semibold text-slate-900 tabular-nums">
        {days}-day streak
        <span className="ml-1.5 font-normal text-slate-500">· Level {level} {name}</span>
      </p>
    </div>
  )
}
