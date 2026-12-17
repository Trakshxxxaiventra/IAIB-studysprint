'use client'

// Top header (laptop): app name + nav pills for every surface. On phones the
// header stays slim (logo + theme toggle + Settings gear) and the seven primary
// tabs move to the fixed bottom tab bar (blueprint Section 8.3). The Pro tier
// adds the Focus / Cards / Coach / Insights destinations, the theme toggle,
// and the command-palette trigger (Ctrl/Cmd+K) - the power-user entry point.

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useStudy } from './StudyProvider'
import { BoltIcon, CogIcon, MoonIcon, SunIcon, SearchIcon } from './Icons'

const NAV = [
  { href: '/', label: 'Dashboard' },
  { href: '/focus', label: 'Focus' },
  { href: '/cards', label: 'Cards' },
  { href: '/syllabus', label: 'Syllabus' },
  { href: '/coach', label: 'Coach' },
  { href: '/insights', label: 'Insights' },
  { href: '/history', label: 'History' },
  { href: '/settings', label: 'Settings' },
] as const

function isActive(pathname: string, href: string): boolean {
  return href === '/' ? pathname === '/' : pathname.startsWith(href)
}

export function Header() {
  const pathname = usePathname()
  const { storageError, data, hydrated, setTheme } = useStudy()
  const dark = data.settings.theme === 'dark'

  // Show the right modifier key per platform AFTER mount (no hydration
  // mismatch: the server always renders the same default, and the swap lands
  // one tick later inside a timer callback).
  const [modLabel, setModLabel] = useState('Ctrl K')
  useEffect(() => {
    const timer = setTimeout(() => {
      if (/Mac|iPhone|iPad/.test(navigator.userAgent)) setModLabel('⌘K')
    }, 0)
    return () => clearTimeout(timer)
  }, [])

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/90 backdrop-blur print:hidden">
      <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <Link href="/" className="flex min-h-11 items-center gap-2">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white">
            <BoltIcon className="h-5 w-5" />
          </span>
          <span className="flex flex-col leading-tight">
            <span className="text-lg font-semibold tracking-tight text-slate-900">StudySprint</span>
            <span className="hidden text-xs text-slate-500 sm:block">
              Know where your study time goes
            </span>
          </span>
        </Link>

        {/* Nav pills - laptop; the bottom tab bar takes over below md */}
        <nav aria-label="Primary" className="hidden gap-1 lg:flex">
          {NAV.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              aria-current={isActive(pathname, item.href) ? 'page' : undefined}
              className={`rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                isActive(pathname, item.href)
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              {item.label}
            </Link>
          ))}
        </nav>

        {/* Always visible: theme toggle + Settings gear (phones too) */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              window.dispatchEvent(
                new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, metaKey: true, bubbles: true })
              )
            }}
            disabled={!hydrated}
            aria-label="Open quick find (Ctrl K or Command K)"
            title="Quick find — Ctrl K / ⌘K"
            className="flex h-10 items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 text-sm text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 sm:px-3"
          >
            <SearchIcon className="h-4 w-4" />
            <span className="hidden font-medium sm:inline">Find</span>
            <kbd className="hidden rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-semibold text-slate-500 md:inline">
              {modLabel}
            </kbd>
          </button>
          <button
            type="button"
            onClick={() => setTheme(dark ? 'light' : 'dark')}
            disabled={!hydrated}
            aria-label={dark ? 'Switch to light theme' : 'Switch to dark theme'}
            className="flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
          >
            {dark ? <SunIcon className="h-5 w-5" /> : <MoonIcon className="h-5 w-5" />}
          </button>
          <Link
            href="/settings"
            aria-current={isActive(pathname, '/settings') ? 'page' : undefined}
            className={`flex h-10 items-center gap-1.5 rounded-lg border px-3 text-sm font-medium transition-colors ${
              isActive(pathname, '/settings')
                ? 'border-indigo-600 bg-indigo-600 text-white'
                : 'border-slate-200 text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <CogIcon className="h-5 w-5" />
            <span className="hidden xs:inline sm:inline">Settings</span>
          </Link>
        </div>
      </div>
      {storageError && (
        <div
          role="alert"
          className="bg-rose-50 px-4 py-2 text-center text-sm font-medium text-rose-700"
        >
          {storageError}
        </div>
      )}
    </header>
  )
}
