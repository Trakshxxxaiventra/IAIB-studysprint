'use client'

// HistoryList (blueprint F2 + F3): every record newest-first, one row per
// session with subject, date, minutes and a confidence chip. Edit and delete
// are always reachable; delete asks with a small INLINE confirm - never a
// dead-end dialog - and updates storage + UI in one action.

import { useState } from 'react'
import type { SessionRecord } from '@/lib/types'
import { addDays } from '@/lib/week'
import { useStudy } from './StudyProvider'
import { PencilIcon, TrashIcon } from './Icons'
import { useToast } from './Toast'

interface HistoryListProps {
  records: SessionRecord[]
  onEdit: (record: SessionRecord) => void
}

const CONFIDENCE_STYLES: Record<number, string> = {
  1: 'bg-rose-50 text-rose-700 ring-rose-200',
  2: 'bg-orange-50 text-orange-700 ring-orange-200',
  3: 'bg-amber-50 text-amber-700 ring-amber-200',
  4: 'bg-lime-50 text-lime-700 ring-lime-200',
  5: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
}

export function ConfidenceChip({ value }: { value: number }) {
  return (
    <span
      className={`inline-flex min-h-8 items-center rounded-full px-2.5 text-xs font-semibold ring-1 ${CONFIDENCE_STYLES[value] ?? CONFIDENCE_STYLES[3]}`}
      title={`Confidence ${value} of 5`}
    >
      Conf. {value}/5
    </span>
  )
}

/** Friendly date label: Today / Yesterday / weekday, date (local time). */
export function formatDateLabel(date: string, today: string): string {
  if (date === today) return 'Today'
  if (date === addDays(today, -1)) return 'Yesterday'
  const d = new Date(`${date}T12:00:00`)
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
}

export function HistoryList({ records, onEdit }: HistoryListProps) {
  const { deleteRecord, restoreRecord, today } = useStudy()
  const { showToast } = useToast()
  const [confirmId, setConfirmId] = useState<string | null>(null)

  return (
    <ul className="space-y-2">
      {records.map((record) => (
        <li
          key={record.id}
          className="rounded-xl bg-white p-3 shadow-sm ring-1 ring-slate-200 sm:p-4"
        >
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <div className="flex min-w-0 flex-1 flex-col sm:flex-row sm:items-center sm:gap-3">
              <span className="inline-flex w-fit min-h-6 items-center rounded-md bg-indigo-50 px-2 py-1 text-xs font-semibold text-indigo-700 tabular-nums">
                {formatDateLabel(record.date, today)}
              </span>
              <span className="truncate text-base font-semibold text-slate-900">
                {record.subject}
              </span>
              <span className="text-sm text-slate-500 tabular-nums">{record.minutes} min</span>
            </div>
            <ConfidenceChip value={record.confidence} />
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => onEdit(record)}
                aria-label={`Edit ${record.subject} session`}
                className="flex min-h-11 min-w-11 items-center justify-center rounded-lg border border-slate-200 text-slate-600 transition-colors hover:bg-slate-50"
              >
                <PencilIcon />
              </button>
              <button
                type="button"
                onClick={() => setConfirmId(confirmId === record.id ? null : record.id)}
                aria-label={`Delete ${record.subject} session`}
                aria-expanded={confirmId === record.id}
                className="flex min-h-11 min-w-11 items-center justify-center rounded-lg border border-slate-200 text-rose-600 transition-colors hover:bg-rose-50"
              >
                <TrashIcon />
              </button>
            </div>
          </div>

          {confirmId === record.id && (
            <div
              role="alertdialog"
              aria-label="Confirm delete"
              className="mt-3 flex flex-wrap items-center gap-2 rounded-lg bg-rose-50 p-3 text-sm"
            >
              <span className="mr-auto font-medium text-rose-700">
                Delete this {record.subject} session ({record.minutes} min)?
              </span>
              <button
                type="button"
                onClick={() => {
                  const removed = record
                  deleteRecord(record.id)
                  setConfirmId(null)
                  showToast({
                    message: `Deleted ${record.subject} (${record.minutes} min)`,
                    tone: 'info',
                    action: { label: 'Undo', run: () => restoreRecord(removed) },
                  })
                }}
                className="min-h-11 rounded-lg bg-rose-600 px-4 font-semibold text-white transition-colors hover:bg-rose-700"
              >
                Delete
              </button>
              <button
                type="button"
                onClick={() => setConfirmId(null)}
                className="min-h-11 rounded-lg border border-slate-300 bg-white px-4 font-medium text-slate-700 transition-colors hover:bg-slate-50"
              >
                Keep it
              </button>
            </div>
          )}
        </li>
      ))}
    </ul>
  )
}
