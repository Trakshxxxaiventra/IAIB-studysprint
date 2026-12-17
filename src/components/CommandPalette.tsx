'use client'

// Command palette (Pro tier): Ctrl/Cmd+K opens one search box over the whole
// app - jump to any tab, start a focus block, open the AI card forge, toggle
// the theme, or find any session/card by text. Pure presentation over the
// provider: the same data the dashboards use, nothing extra is stored.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useStudy } from './StudyProvider'
import { SearchIcon } from './Icons'

interface PaletteItem {
  id: string
  group: 'Actions' | 'Sessions' | 'Cards'
  label: string
  hint?: string
  run: () => void
}

export function CommandPalette() {
  const router = useRouter()
  const { hydrated, data, dashboard, dueCards, knownSubjects, setTheme } = useStudy()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [selectedIndex, setSelectedIndex] = useState(0)
  const inputRef = useRef<HTMLInputElement | null>(null)
  const listRef = useRef<HTMLDivElement | null>(null)
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([])

  // Global hotkey: Ctrl/Cmd+K opens, Esc closes. Never hijacks typing: the
  // listener only opens on the combo, everything else happens while the
  // palette's own input has focus.
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setOpen((wasOpen) => {
          if (wasOpen) return false
          setQuery('')
          setSelectedIndex(0)
          return true
        })
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  // Focus the input whenever the palette opens. Selection reset happens in
  // every open path (hotkey, query change), never as an effect side effect.
  useEffect(() => {
    if (!open) return
    const timer = setTimeout(() => inputRef.current?.focus(), 0)
    return () => clearTimeout(timer)
  }, [open])

  const go = useCallback(
    (href: string, hash?: string) => {
      setOpen(false)
      router.push(hash ? `${href}${hash}` : href)
      if (hash) {
        // Give the destination page a beat to mount before scrolling.
        setTimeout(() => {
          if (href !== '/' || !window.location.hash) {
            const el = document.getElementById(hash.slice(1))
            el?.scrollIntoView({ behavior: 'smooth', block: 'start' })
          }
        }, 150)
      }
    },
    [router]
  )

  const actions: PaletteItem[] = useMemo(() => {
    const nav: PaletteItem[] = [
      { id: 'nav-dashboard', group: 'Actions', label: 'Go to Dashboard', hint: 'Home', run: () => go('/') },
      { id: 'nav-focus', group: 'Actions', label: 'Go to Focus timer', hint: 'Pomodoro', run: () => go('/focus') },
      { id: 'nav-cards', group: 'Actions', label: 'Go to Cards', hint: 'Decks & review', run: () => go('/cards') },
      { id: 'nav-syllabus', group: 'Actions', label: 'Go to Syllabus', hint: 'Chapter tracker', run: () => go('/syllabus') },
      { id: 'nav-coach', group: 'Actions', label: 'Go to Coach', hint: 'AI chat', run: () => go('/coach') },
      { id: 'nav-insights', group: 'Actions', label: 'Go to Insights', hint: 'Analytics', run: () => go('/insights') },
      { id: 'nav-history', group: 'Actions', label: 'Go to History', hint: 'All sessions', run: () => go('/history') },
      { id: 'nav-settings', group: 'Actions', label: 'Go to Settings', hint: 'Goal, backup', run: () => go('/settings') },
      { id: 'nav-welcome', group: 'Actions', label: 'Product tour and pricing', hint: 'Welcome', run: () => go('/welcome') },
    ]
    const quick: PaletteItem[] = [
      {
        id: 'act-log',
        group: 'Actions',
        label: 'Log a study session',
        hint: 'Quick add',
        run: () => go('/', '#quick-add'),
      },
      {
        id: 'act-review',
        group: 'Actions',
        label:
          dueCards.length > 0
            ? `Review due cards (${dueCards.length})`
            : 'Open card review',
        hint: 'SM-2 queue',
        run: () => go('/cards'),
      },
      {
        id: 'act-forge',
        group: 'Actions',
        label: 'Generate cards with AI',
        hint: 'Card Forge',
        run: () => go('/cards', '#forge'),
      },
      {
        id: 'act-plan',
        group: 'Actions',
        label: 'Build an AI study plan',
        hint: 'Coach tab',
        run: () => go('/coach', '#plan'),
      },
      {
        id: 'act-theme',
        group: 'Actions',
        label:
          data.settings.theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme',
        hint: 'Appearance',
        run: () => {
          setTheme(data.settings.theme === 'dark' ? 'light' : 'dark')
          setOpen(false)
        },
      },
    ]
    return [...quick, ...nav]
  }, [go, dueCards.length, data.settings.theme, setTheme])

  const filtered: PaletteItem[] = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return actions.slice(0, 9)

    const matchedActions = actions.filter(
      (a) =>
        a.label.toLowerCase().includes(q) ||
        (a.hint?.toLowerCase().includes(q) ?? false)
    )

    const sessions: PaletteItem[] = dashboard.sortedRecords
      .filter(
        (r) =>
          r.subject.toLowerCase().includes(q) ||
          r.date.includes(q) ||
          String(r.minutes) === q
      )
      .slice(0, 5)
      .map((r) => ({
        id: `session-${r.id}`,
        group: 'Sessions' as const,
        label: `${r.subject} · ${r.minutes} min`,
        hint: r.date,
        run: () => go('/history'),
      }))

    const cards: PaletteItem[] = data.flashcards
      .filter(
        (c) =>
          c.front.toLowerCase().includes(q) ||
          c.back.toLowerCase().includes(q) ||
          c.subject.toLowerCase().includes(q)
      )
      .slice(0, 5)
      .map((c) => ({
        id: `card-${c.id}`,
        group: 'Cards' as const,
        label: c.front.length > 60 ? `${c.front.slice(0, 60)}…` : c.front,
        hint: c.subject,
        run: () => go('/cards'),
      }))

    const results = [...matchedActions, ...sessions, ...cards]
    return results.length > 0 ? results : actions.filter((a) => a.label.toLowerCase().includes('go to')).slice(0, 5)
  }, [query, actions, dashboard.sortedRecords, data.flashcards, go])

  const grouped = useMemo(() => {
    const groups: { title: string; items: PaletteItem[] }[] = []
    for (const item of filtered) {
      const last = groups[groups.length - 1]
      if (last && last.title === item.group) last.items.push(item)
      else groups.push({ title: item.group, items: [item] })
    }
    return groups
  }, [filtered])

  const runSelected = useCallback(
    (index: number) => {
      const item = filtered[index]
      if (item) item.run()
      else setOpen(false)
    },
    [filtered]
  )

  function handleInputKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Escape') {
      event.preventDefault()
      setOpen(false)
      return
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setSelectedIndex((i) => Math.min(i + 1, filtered.length - 1))
      return
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault()
      setSelectedIndex((i) => Math.max(i - 1, 0))
      return
    }
    if (event.key === 'Enter') {
      event.preventDefault()
      runSelected(selectedIndex)
    }
  }

  // Keep the highlighted item in view while arrowing through the list.
  useEffect(() => {
    itemRefs.current[selectedIndex]?.scrollIntoView({ block: 'nearest' })
  }, [selectedIndex])

  if (!hydrated || !open) return null

  let flatIndex = -1

  return (
    <div
      className="fixed inset-0 z-50 print:hidden"
      role="dialog"
      aria-modal="true"
      aria-label="Command palette"
    >
      {/* backdrop: click to close */}
      <button
        type="button"
        aria-label="Close command palette"
        onClick={() => setOpen(false)}
        className="absolute inset-0 h-full w-full cursor-default bg-slate-900/45 backdrop-blur-sm"
      />
      <div className="relative mx-auto mt-[12vh] w-[calc(100%-2rem)] max-w-xl rounded-2xl bg-white shadow-2xl ring-1 ring-slate-200">
        <div className="flex items-center gap-2 border-b border-slate-200 px-4 py-3">
          <SearchIcon className="h-5 w-5 shrink-0 text-slate-400" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setSelectedIndex(0)
            }}
            onKeyDown={handleInputKeyDown}
            placeholder="Search commands, sessions, cards..."
            aria-label="Search commands, sessions, cards"
            className="min-h-9 w-full bg-transparent text-base text-slate-900 outline-none placeholder:text-slate-400"
          />
          <kbd className="shrink-0 rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-medium text-slate-500">
            Esc
          </kbd>
        </div>
        <div ref={listRef} className="max-h-[55vh] overflow-y-auto p-2">
          {grouped.length === 0 ? (
            <p className="p-4 text-center text-sm text-slate-500">
              Nothing matches that search.
            </p>
          ) : (
            grouped.map((group) => (
              <div key={group.title}>
                <p className="px-2 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  {group.title}
                </p>
                {group.items.map((item) => {
                  flatIndex += 1
                  const index = flatIndex
                  const selected = index === selectedIndex
                  return (
                    <button
                      key={item.id}
                      ref={(el) => {
                        itemRefs.current[index] = el
                      }}
                      type="button"
                      onMouseEnter={() => setSelectedIndex(index)}
                      onClick={() => runSelected(index)}
                      className={`flex w-full items-center justify-between gap-3 rounded-lg px-2.5 py-2 text-left text-sm transition-colors ${
                        selected ? 'bg-indigo-600 text-white' : 'text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      <span className="min-w-0 truncate font-medium">{item.label}</span>
                      {item.hint && (
                        <span
                          className={`shrink-0 text-xs ${selected ? 'text-indigo-100' : 'text-slate-400'}`}
                        >
                          {item.hint}
                        </span>
                      )}
                    </button>
                  )
                })}
              </div>
            ))
          )}
        </div>
        <div className="flex items-center justify-between gap-2 border-t border-slate-200 px-4 py-2 text-[11px] text-slate-400">
          <span>
            {knownSubjects.length > 0 ? `${knownSubjects.length} subjects tracked` : 'StudySprint'}
          </span>
          <span className="flex items-center gap-2">
            <kbd className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5">↑↓</kbd>
            navigate
            <kbd className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5">↵</kbd>
            open
          </span>
        </div>
      </div>
    </div>
  )
}
