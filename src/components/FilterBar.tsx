'use client'

// FilterBar (blueprint F4): three controls that COMPOSE - a subject dropdown
// (the "category"), a from/to date pair, and a free-text search across
// subject, date and minutes (Pro-tier deepening: it used to match subject
// names only). Filters combine with newest-first ordering; the reset restores
// the full list in one click. The dashboard always computes from ALL records -
// filtering never changes dashboard numbers.

import { useMemo } from 'react'
import type { SessionRecord } from '@/lib/types'

export interface FilterState {
  subject: string
  from: string
  to: string
  search: string
}

export const EMPTY_FILTERS: FilterState = { subject: '', from: '', to: '', search: '' }

export function isFiltering(f: FilterState): boolean {
  return Boolean(f.subject || f.from || f.to || f.search.trim())
}

export function applyFilters(
  records: SessionRecord[],
  filters: FilterState
): SessionRecord[] {
  const search = filters.search.trim().toLowerCase()
  return records.filter((r) => {
    if (filters.subject && r.subject.trim().toLowerCase() !== filters.subject) return false
    if (filters.from && r.date < filters.from) return false
    if (filters.to && r.date > filters.to) return false
    if (
      search &&
      !r.subject.trim().toLowerCase().includes(search) &&
      !r.date.includes(search) &&
      String(r.minutes) !== search
    ) {
      return false
    }
    return true
  })
}

interface FilterBarProps {
  filters: FilterState
  onChange: (filters: FilterState) => void
  subjects: string[]
  total: number
  visible: number
}

export function FilterBar({ filters, onChange, subjects, total, visible }: FilterBarProps) {
  const active = useMemo(() => isFiltering(filters), [filters])

  const set = (patch: Partial<FilterState>) => onChange({ ...filters, ...patch })

  return (
    <div className="rounded-xl bg-white p-3 shadow-sm ring-1 ring-slate-200 sm:p-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-36 flex-1">
          <label htmlFor="filter-subject" className="mb-1 block text-sm font-medium text-slate-700">
            Subject
          </label>
          <select
            id="filter-subject"
            value={filters.subject}
            onChange={(e) => set({ subject: e.target.value })}
            className="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-base text-slate-900"
          >
            <option value="">All subjects</option>
            {subjects.map((s) => (
              <option key={s} value={s.toLowerCase()}>
                {s}
              </option>
            ))}
          </select>
        </div>

        <div className="min-w-32 flex-1">
          <label htmlFor="filter-from" className="mb-1 block text-sm font-medium text-slate-700">
            From
          </label>
          <input
            id="filter-from"
            type="date"
            value={filters.from}
            onChange={(e) => set({ from: e.target.value })}
            className="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-base text-slate-900"
          />
        </div>

        <div className="min-w-32 flex-1">
          <label htmlFor="filter-to" className="mb-1 block text-sm font-medium text-slate-700">
            To
          </label>
          <input
            id="filter-to"
            type="date"
            value={filters.to}
            onChange={(e) => set({ to: e.target.value })}
            className="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-base text-slate-900"
          />
        </div>

        <div className="min-w-36 flex-[2]">
          <label htmlFor="filter-search" className="mb-1 block text-sm font-medium text-slate-700">
            Search
          </label>
          <input
            id="filter-search"
            type="search"
            autoComplete="off"
            value={filters.search}
            onChange={(e) => set({ search: e.target.value })}
            placeholder="Subject, date or minutes..."
            className="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-base text-slate-900"
          />
        </div>

        {active && (
          <button
            type="button"
            onClick={() => onChange({ ...EMPTY_FILTERS })}
            className="min-h-11 rounded-lg border border-indigo-200 bg-indigo-50 px-4 text-sm font-semibold text-indigo-700 transition-colors hover:bg-indigo-100"
          >
            Reset filters
          </button>
        )}
      </div>

      <p aria-live="polite" className="mt-2 text-sm text-slate-500 tabular-nums">
        {active
          ? `${visible} of ${total} sessions match your filters`
          : `${total} ${total === 1 ? 'session' : 'sessions'} saved, newest first`}
      </p>
    </div>
  )
}
