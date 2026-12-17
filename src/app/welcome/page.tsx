// Welcome / product tour (R1): a fully static marketing page for the IAIB
// Buildathon entry - hero, the seven-module tour, how-it-works, and the
// Free vs Pro pricing section. No client hooks and no dynamic data, so it
// renders safely under cacheComponents.

import type { Metadata } from 'next'
import type { ComponentType } from 'react'
import Link from 'next/link'
import {
  BoltIcon,
  CardsIcon,
  ChartIcon,
  CloudIcon,
  ListIcon,
  SparkleIcon,
  TimerIcon,
} from '@/components/Icons'

export const metadata: Metadata = {
  title: 'Product tour and pricing — StudySprint',
  description: 'A guided tour of every StudySprint module and the Free vs Pro tiers.',
}

const CHIP = 'rounded-full bg-indigo-50 px-3 py-1 text-xs font-medium text-indigo-700'
const CARD = 'rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200 sm:p-5'

type Feature = {
  name: string
  blurb: string
  icon: ComponentType<{ className?: string }>
  tone: 'indigo' | 'violet'
  wide?: boolean
}

const FEATURES: Feature[] = [
  {
    name: 'Dashboard',
    blurb: 'Streaks, daily quests, XP levels and an exam countdown, computed live from every session.',
    icon: BoltIcon,
    tone: 'indigo',
  },
  {
    name: 'Focus',
    blurb: 'A pomodoro timer whose finished blocks log themselves as study sessions.',
    icon: TimerIcon,
    tone: 'indigo',
  },
  {
    name: 'Cards',
    blurb: 'SM-2 spaced repetition, plus the AI Card Forge to draft whole decks.',
    icon: CardsIcon,
    tone: 'indigo',
  },
  {
    name: 'Coach',
    blurb: 'GLM-powered chat grounded in your real data, with AI study plans.',
    icon: SparkleIcon,
    tone: 'violet',
  },
  {
    name: 'Insights',
    blurb: 'A heatmap, subject trends and a printable weekly report.',
    icon: ChartIcon,
    tone: 'indigo',
  },
  {
    name: 'History',
    blurb: 'Edit and filter every session, or browse the calendar view.',
    icon: ListIcon,
    tone: 'indigo',
  },
  {
    name: 'Cloud sync',
    blurb: 'Backup codes that restore your full snapshot on any device or browser.',
    icon: CloudIcon,
    tone: 'indigo',
    wide: true,
  },
]

const STEPS = [
  {
    title: 'Track a session',
    text: 'Log minutes by hand or let the Focus timer file the finished pomodoro block for you.',
  },
  {
    title: 'Review due cards',
    text: 'Clear the SM-2 queue each day; every rating reschedules that card automatically.',
  },
  {
    title: 'Level up',
    text: 'Logged minutes feed streaks, XP levels and quests, so the week turns into visible progress.',
  },
]

const FREE_FEATURES = [
  'Local tracking of every session',
  'SM-2 spaced-repetition flashcards',
  'Pomodoro focus timer',
  'Insights and badges',
  'Offline-first (PWA)',
]

const PRO_FEATURES = [
  'AI Coach chat',
  'AI Card Forge generation',
  'AI study plans',
  'Cloud sync codes',
  'Printable reports',
]

function CheckIcon({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg
      className={className}
      fill="none"
      viewBox="0 0 24 24"
      strokeWidth={2.2}
      stroke="currentColor"
      aria-hidden="true"
    >
      <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
    </svg>
  )
}

export default function WelcomePage() {
  return (
    <div className="space-y-10 sm:space-y-12">
      {/* Hero */}
      <section aria-labelledby="welcome-hero" className="pt-6 sm:pt-10">
        <span className={CHIP}>Built for the IAIB Buildathon</span>
        <h1
          id="welcome-hero"
          className="mt-4 text-balance text-3xl font-bold tracking-tight text-slate-900 sm:text-5xl"
        >
          StudySprint — Know where your study time goes
        </h1>
        <p className="mt-4 max-w-2xl text-base leading-relaxed text-slate-600 sm:text-lg">
          A gamified study tracker that turns every logged minute into streaks, XP and
          quests — with a real AI coach grounded in your actual data, not generic advice.
        </p>
        <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center">
          <Link
            href="/"
            className="inline-flex min-h-11 items-center justify-center rounded-lg bg-indigo-600 px-5 text-sm font-semibold text-white transition-colors hover:bg-indigo-700"
          >
            Open the app
          </Link>
          <Link
            href="/coach"
            className="inline-flex min-h-11 items-center justify-center rounded-lg border border-slate-300 bg-white px-5 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50"
          >
            Meet your AI coach
          </Link>
        </div>
      </section>

      {/* Feature grid: one card per module */}
      <section aria-labelledby="welcome-features">
        <p className="text-xs font-semibold uppercase tracking-wider text-indigo-600">
          Features
        </p>
        <h2
          id="welcome-features"
          className="mt-1 text-2xl font-semibold tracking-tight text-slate-900"
        >
          One app, seven modules
        </h2>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-500">
          Every surface computes from the same local snapshot — nothing is bolted on.
        </p>
        <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((feature) => {
            const Icon = feature.icon
            const tone =
              feature.tone === 'violet'
                ? 'bg-violet-50 text-violet-600'
                : 'bg-indigo-50 text-indigo-600'
            return (
              <article
                key={feature.name}
                className={
                  feature.wide
                    ? `${CARD} sm:col-span-2 sm:flex sm:items-center sm:gap-4 lg:col-span-3`
                    : CARD
                }
              >
                <span
                  className={`flex h-9 w-9 items-center justify-center rounded-lg ${tone} ${
                    feature.wide ? 'shrink-0' : ''
                  }`}
                >
                  <Icon className="h-5 w-5" />
                </span>
                <div className={feature.wide ? 'mt-3 sm:mt-0 sm:flex-1' : 'mt-3'}>
                  <h3 className="text-sm font-semibold text-slate-900">{feature.name}</h3>
                  <p className="mt-1 text-sm leading-relaxed text-slate-600">
                    {feature.blurb}
                  </p>
                </div>
                {feature.wide && (
                  <span className="mt-3 inline-flex shrink-0 sm:mt-0">
                    <span className={CHIP}>Pro tier</span>
                  </span>
                )}
              </article>
            )
          })}
        </div>
      </section>

      {/* How it works */}
      <section aria-labelledby="welcome-how">
        <p className="text-xs font-semibold uppercase tracking-wider text-indigo-600">
          How it works
        </p>
        <h2
          id="welcome-how"
          className="mt-1 text-2xl font-semibold tracking-tight text-slate-900"
        >
          Track. Review. Level up.
        </h2>
        <ol className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-3">
          {STEPS.map((step, index) => (
            <li key={step.title} className={CARD}>
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-indigo-600 text-sm font-bold text-white">
                {index + 1}
              </span>
              <h3 className="mt-3 text-sm font-semibold text-slate-900">{step.title}</h3>
              <p className="mt-1 text-sm leading-relaxed text-slate-600">{step.text}</p>
            </li>
          ))}
        </ol>
      </section>

      {/* Pricing */}
      <section aria-labelledby="welcome-pricing">
        <p className="text-xs font-semibold uppercase tracking-wider text-indigo-600">
          Pricing
        </p>
        <h2
          id="welcome-pricing"
          className="mt-1 text-2xl font-semibold tracking-tight text-slate-900"
        >
          Free vs Pro
        </h2>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-500">
          The whole tracker is free forever. The AI tier is Pro — and every Pro feature is
          unlocked during the Buildathon.
        </p>
        <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2 md:gap-5">
          {/* Free card */}
          <article className={`${CARD} flex flex-col`}>
            <h3 className="text-lg font-semibold text-slate-900">Free</h3>
            <p className="mt-0.5 text-sm font-medium text-indigo-600">Everything local</p>
            <ul className="mt-4 flex-1 space-y-2.5">
              {FREE_FEATURES.map((feature) => (
                <li key={feature} className="flex items-start gap-2.5">
                  <CheckIcon className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                  <span className="text-sm text-slate-600">{feature}</span>
                </li>
              ))}
            </ul>
            <Link
              href="/"
              className="mt-5 inline-flex min-h-11 items-center justify-center rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50"
            >
              Open the app
            </Link>
          </article>

          {/* Pro card */}
          <article className="relative flex flex-col rounded-xl bg-white p-4 shadow-md ring-2 ring-indigo-600 sm:p-5">
            <span className="absolute -top-3 right-5 rounded-full bg-indigo-600 px-3 py-1 text-xs font-semibold text-white">
              Most popular
            </span>
            <h3 className="text-lg font-semibold text-slate-900">Pro</h3>
            <p className="mt-0.5 text-sm font-medium text-violet-600">The AI tier</p>
            <ul className="mt-4 flex-1 space-y-2.5">
              {PRO_FEATURES.map((feature) => (
                <li key={feature} className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                  <CheckIcon className="h-4 w-4 shrink-0 text-indigo-600" />
                  <span className="text-sm text-slate-600">{feature}</span>
                  <span className="ml-auto rounded-full bg-emerald-50 px-2.5 py-0.5 text-[10px] font-medium text-emerald-700">
                    Free during Buildathon
                  </span>
                </li>
              ))}
            </ul>
            <Link
              href="/coach"
              className="mt-5 inline-flex min-h-11 items-center justify-center rounded-lg bg-violet-600 px-4 text-sm font-semibold text-white transition-colors hover:bg-violet-700"
            >
              Meet your AI coach
            </Link>
          </article>
        </div>
      </section>

      {/* Footer note */}
      <footer className="border-t border-slate-200 pt-6 text-center">
        <p className="text-sm text-slate-500">
          Single-tenant by design — your data lives in your browser, with optional cloud
          backup codes.
        </p>
        <p className="mt-2">
          <Link
            href="/"
            className="text-sm font-semibold text-indigo-600 transition-colors hover:text-indigo-700"
          >
            Back to the app
          </Link>
        </p>
      </footer>
    </div>
  )
}
