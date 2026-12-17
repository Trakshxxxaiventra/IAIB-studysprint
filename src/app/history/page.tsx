'use client'

// History (blueprint F2 + F3 + F4): the same SessionForm (add + edit), the
// composable filter bar, and every saved record newest-first. Records persist
// through refresh and restart - data lives in this browser, no account needed.
// The "Month in view" calendar above the list is purely additive: it derives
// from the same records and reuses the FilterBar's date state.

import { useMemo, useState } from 'react'
import { useStudy } from '@/components/StudyProvider'
import { SessionForm } from '@/components/SessionForm'
import { HistoryList } from '@/components/HistoryList'
import { StudyCalendar } from '@/components/StudyCalendar'
import {
  EMPTY_FILTERS,
  FilterBar,
  applyFilters,
  type FilterState,
} from '@/components/FilterBar'
import { DemoDataButton, EmptyState, NoResults } from '@/components/EmptyState'
import type { SessionRecord } from '@/lib/types'

export default function HistoryPage() {
  const { dashboard, hydrated, knownSubjects, today } = useStudy()
  const [filters, setFilters] = useState<FilterState>({ ...EMPTY_FILTERS })
  // 'YYYY-MM' the calendar is pinned to once the visitor navigates; null =
  // follow the current month. Pure string state - "today" itself comes from
  // the provider, so no clock is read during render.
  const [viewMonth, setViewMonth] = useState<string | null>(null)
  const [editing, setEditing] = useState<SessionRecord | null>(null)
  const [justEdited, setJustEdited] = useState(false)

  const visibleRecords = useMemo(
    () => applyFilters(dashboard.sortedRecords, filters),
    [dashboard.sortedRecords, filters]
  )

  if (!hydrated) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <p className="text-sm text-slate-500">Loading your history...</p>
      </div>
    )
  }

  const allRecords = dashboard.sortedRecords
  const editingRecord = editing ? allRecords.find((r) => r.id === editing.id) ?? null : null

  // Calendar month: the visitor's pinned month, else the current one. Only
  // computed behind the hydration guard above, so "today" is a real
  // client-side date string - nothing here calls the clock.
  const monthInView = viewMonth ?? today.slice(0, 7)
  // The calendar marks a day as selected only when the date filter pins
  // exactly one day (from === to), which is what a day click sets.
  const selectedDate = filters.from !== '' && filters.from === filters.to ? filters.from : ''

  return (
    <div className="space-y-4">
      <div className="hidden md:block">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">History</h1>
        <p className="mt-1 text-sm text-slate-500">
          Every session you log, newest first - edit or delete any record and the dashboard
          follows instantly.
        </p>
      </div>

      {allRecords.length === 0 ? (
        <>
          <EmptyState />
          <SessionForm mode="add" />
        </>
      ) : (
        <>
          {/* One form, two modes: add by default, edit when a row asks for it */}
          {editingRecord ? (
            <div className="space-y-2">
              <p
                className="text-sm font-medium text-indigo-700"
                role="status"
                aria-live="polite"
              >
                Editing “{editingRecord.subject} · {editingRecord.date}” - save to update
                everything.
              </p>
              <SessionForm
                mode="edit"
                record={editingRecord}
                onSaved={() => {
                  setEditing(null)
                  setJustEdited(true)
                }}
                onCancel={() => setEditing(null)}
              />
            </div>
          ) : (
            <>
              {justEdited && (
                <p className="text-sm font-medium text-emerald-700" role="status">
                  Saved - dashboard totals, chart, progress and alerts updated.
                </p>
              )}
              <SessionForm mode="add" />
            </>
          )}

          <FilterBar
            filters={filters}
            onChange={(next) => {
              setFilters(next)
              setJustEdited(false)
            }}
            subjects={knownSubjects}
            total={allRecords.length}
            visible={visibleRecords.length}
          />

          {monthInView ? (
            <StudyCalendar
              records={allRecords}
              today={today}
              month={monthInView}
              onMonthChange={setViewMonth}
              selectedDate={selectedDate}
              onSelectDay={(date) => {
                // Same filter state the FilterBar writes to: pin from/to to
                // the clicked day, keeping any subject/search filter intact.
                // Clicking the already-selected day clears the date filter.
                setFilters((prev) =>
                  prev.from === date && prev.to === date
                    ? { ...prev, from: '', to: '' }
                    : { ...prev, from: date, to: date }
                )
                setJustEdited(false)
              }}
            />
          ) : null}

          {visibleRecords.length === 0 ? (
            <NoResults onReset={() => setFilters({ ...EMPTY_FILTERS })} />
          ) : (
            <HistoryList
              records={visibleRecords}
              onEdit={(record) => {
                setEditing(record)
                window.scrollTo({ top: 0, behavior: 'smooth' })
              }}
            />
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <p className="text-xs text-slate-500">
              Filters only change this list - dashboard numbers always use every record.
            </p>
            <DemoDataButton label="Load demo data" />
          </div>
        </>
      )}
    </div>
  )
}
