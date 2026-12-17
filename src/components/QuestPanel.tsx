'use client'

// QuestPanel (Pro tier): the three daily quests on the dashboard - log minutes,
// review cards, finish focus blocks - all derived live from the data (nothing
// extra is stored), so they stay in sync across restores and devices. Finishing
// all three flips the panel into a "perfect study day" celebration.

import { useStudy } from './StudyProvider'
import { allQuestsDone, computeQuests, questFooterLabel } from '@/lib/quests'
import { BoltIcon, CardsIcon, TimerIcon, SparkleIcon } from './Icons'
import Link from 'next/link'

const QUEST_ICONS = {
  'log-time': <BoltIcon className="h-4 w-4" />,
  'review-cards': <CardsIcon className="h-4 w-4" />,
  'focus-blocks': <TimerIcon className="h-4 w-4" />,
} as const

export function QuestPanel() {
  const { hydrated, data, today } = useStudy()
  if (!hydrated) return null

  const quests = computeQuests(data.records, data.reviews, today)
  const perfect = allQuestsDone(quests)

  return (
    <section className="rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-50 text-amber-600">
            <BoltIcon className="h-5 w-5" />
          </span>
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Today&apos;s quests</h3>
            <p className="text-xs text-slate-500">
              Three goals that reset at midnight - {questFooterLabel(data.records, today)}.
            </p>
          </div>
        </div>
        <p className="text-xs font-semibold tabular-nums">
          {perfect ? (
            <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-emerald-700">
              Perfect study day earned
            </span>
          ) : (
            <span className="rounded-full bg-slate-100 px-2.5 py-1 text-slate-600">
              {quests.filter((q) => q.done).length}/3 done
            </span>
          )}
        </p>
      </div>

      {perfect ? (
        <div className="mt-3 flex items-center gap-3 rounded-lg bg-emerald-50 p-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-600">
            <SparkleIcon className="h-5 w-5" />
          </span>
          <p className="text-sm text-emerald-700">
            <span className="font-semibold">Perfect study day.</span> Minutes logged, cards rated,
            focus blocks finished - the streak and XP are proof. Do it again tomorrow.
          </p>
        </div>
      ) : (
        <ul className="mt-3 space-y-2.5">
          {quests.map((quest) => {
            const percent = Math.min(100, Math.round((quest.progress / quest.target) * 100))
            return (
              <li key={quest.id}>
                <div className="flex items-center justify-between gap-2 text-sm">
                  <span className="flex min-w-0 items-center gap-2">
                    <span
                      className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg ${
                        quest.done
                          ? 'bg-emerald-100 text-emerald-600'
                          : 'bg-slate-100 text-slate-500'
                      }`}
                    >
                      {QUEST_ICONS[quest.id]}
                    </span>
                    <span
                      className={`truncate font-medium ${
                        quest.done ? 'text-emerald-700' : 'text-slate-800'
                      }`}
                    >
                      {quest.title}
                    </span>
                  </span>
                  <span className="shrink-0 text-xs text-slate-500 tabular-nums">
                    {quest.progressLabel}
                  </span>
                </div>
                <div
                  className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-100"
                  role="progressbar"
                  aria-valuemin={0}
                  aria-valuemax={quest.target}
                  aria-valuenow={Math.min(quest.progress, quest.target)}
                  aria-label={`${quest.title}: ${quest.progressLabel}`}
                >
                  <div
                    className={`h-full rounded-full transition-[width] duration-500 ${
                      quest.done
                        ? 'bg-emerald-500'
                        : 'bg-gradient-to-r from-amber-400 to-amber-500'
                    }`}
                    style={{ width: `${percent}%` }}
                  />
                </div>
                <p className="mt-0.5 text-[11px] text-slate-400">{quest.hint}</p>
              </li>
            )
          })}
        </ul>
      )}

      <p className="mt-3 text-xs text-slate-500">
        {'Quests run on your real data - '}
        <Link href="/focus" className="font-medium text-indigo-600 hover:text-indigo-700">
          run a Focus block
        </Link>
        {' or '}
        <Link href="/cards" className="font-medium text-indigo-600 hover:text-indigo-700">
          review due cards
        </Link>
        {' and the bars move instantly.'}
      </p>
    </section>
  )
}
