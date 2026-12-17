'use client'

// Syllabus (Wave 2, schema v3): the per-subject chapter checklist. Chapters
// are plain topics grouped case-insensitively like every other subject
// surface - the same subjects sessions and decks use - and this page is pure
// presentation over the provider: addTopic / toggleTopic / deleteTopic for
// the mutations, groupSyllabus (lib/subjects) for the per-subject groups,
// colors and goals, and the dashboard's perSubject minutes for the weekly
// goal line. No clock is read during render: the hydration guard below keeps
// every derived value behind the client snapshot, and the only timer on the
// page (the 3 s delete-confirm arm) runs inside event handlers.

import { useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { useStudy } from '@/components/StudyProvider'
import { BookIcon, TrashIcon } from '@/components/Icons'
import { groupSyllabus } from '@/lib/subjects'
import { formatMinutes } from '@/lib/format'
import type { SyllabusTopic } from '@/lib/types'

/** Field-scoped messages for the add-chapter form (strings come from addTopic). */
interface AddFormErrors {
  subject?: string
  title?: string
  form?: string
}

/**
 * Row order inside a group: to-do chapters first (newest created first),
 * then done chapters (most recently completed first). ISO-8601 timestamps
 * compare lexicographically, so no Date objects are needed.
 */
function orderTopics(topics: SyllabusTopic[]): SyllabusTopic[] {
  const pending = topics
    .filter((t) => !t.done)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  const completed = topics
    .filter((t) => t.done)
    .sort((a, b) => (b.completedAt ?? b.createdAt).localeCompare(a.completedAt ?? a.createdAt))
  return [...pending, ...completed]
}

export default function SyllabusPage() {
  const { hydrated, data, dashboard, knownSubjects, addTopic, toggleTopic, deleteTopic } =
    useStudy()

  // Add-chapter form state. The subject keeps its value after a successful
  // add so the next chapter for the same subject is one keystroke away.
  const [subject, setSubject] = useState('')
  const [title, setTitle] = useState('')
  const [errors, setErrors] = useState<AddFormErrors>({})

  // Two-step delete confirm: the first click arms a "Sure?" button, the
  // second deletes. The arm auto-releases after 3 s; only one row can be
  // armed at a time. No window.confirm anywhere.
  const [confirmingId, setConfirmingId] = useState<string | null>(null)
  const confirmTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    // Unmount only: release a pending arm timer.
    return () => {
      if (confirmTimer.current) clearTimeout(confirmTimer.current)
    }
  }, [])

  const syllabus = useMemo(
    () => groupSyllabus(data.topics, data.subjects),
    [data.topics, data.subjects]
  )

  // This week's minutes per subject (the rolling-window stats the dashboard
  // chart uses), keyed case-insensitively for the group goal line.
  const weekMinutesByKey = useMemo(() => {
    const map = new Map<string, number>()
    for (const stat of dashboard.perSubject) {
      map.set(stat.subject.trim().toLowerCase(), stat.minutes)
    }
    return map
  }, [dashboard.perSubject])

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const result = addTopic(subject, title)
    if (!result.ok) {
      const message = result.error ?? 'Could not save right now.'
      // Put the provider's exact error under the field it is about.
      if (!subject.trim()) setErrors({ subject: message })
      else if (!title.trim() || title.trim().length > 200) setErrors({ title: message })
      else setErrors({ form: message })
      return
    }
    setErrors({})
    setTitle('')
    // subject is kept for rapid entry of the next chapter.
  }

  function armDelete(id: string) {
    if (confirmTimer.current) clearTimeout(confirmTimer.current)
    setConfirmingId(id)
    confirmTimer.current = setTimeout(() => setConfirmingId(null), 3000)
  }

  function confirmDelete(id: string) {
    if (confirmTimer.current) {
      clearTimeout(confirmTimer.current)
      confirmTimer.current = null
    }
    setConfirmingId(null)
    deleteTopic(id)
  }

  if (!hydrated) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <p className="text-sm text-slate-500">Loading your syllabus...</p>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <div className="hidden md:block">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Syllabus</h1>
        <p className="mt-1 text-sm text-slate-500">
          Track chapters per subject - tick them off as your course moves on.
        </p>
      </div>

      {syllabus.total === 0 ? (
        /* First visit: explain the tracker and point at the demo seed. */
        <section className="rounded-xl border-2 border-dashed border-slate-300 bg-white p-6 text-center sm:p-10">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-indigo-100 text-indigo-600">
            <BookIcon className="h-6 w-6" />
          </span>
          <h2 className="mt-4 text-xl font-semibold text-slate-900">No chapters yet</h2>
          <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-slate-600">
            Add the chapters or topics on your course outline and tick them off as your class
            covers them - progress rolls up per subject with its own color and bar.
          </p>
          <p className="mt-2 text-xs text-slate-500">
            The History and Settings pages can seed demo data - it includes a sample syllabus.
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
            <Link
              href="/history"
              className="inline-flex min-h-11 items-center justify-center rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50"
            >
              Open History
            </Link>
            <Link
              href="/settings"
              className="inline-flex min-h-11 items-center justify-center rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50"
            >
              Open Settings
            </Link>
          </div>
        </section>
      ) : (
        /* Overall progress across every subject. */
        <section
          className="rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200 sm:p-5"
          aria-label="Overall syllabus progress"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <p className="text-xl font-semibold tracking-tight text-slate-900">
              {syllabus.done} of {syllabus.total} chapters done
            </p>
            <p className="text-xl font-bold text-indigo-700">{syllabus.percent}%</p>
          </div>
          <div
            className="mt-3 h-2.5 w-full overflow-hidden rounded-full bg-slate-100"
            role="progressbar"
            aria-label="Overall chapter completion"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={syllabus.percent}
          >
            <div
              className="h-full rounded-full transition-[width]"
              style={{ width: `${syllabus.percent}%`, backgroundColor: '#4f46e5' }}
            />
          </div>
        </section>
      )}

      {/* Add a chapter - subject stays filled for rapid entry after a save. */}
      <section className="rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200 sm:p-5">
        <div className="mb-4">
          <h2 className="text-sm font-semibold text-slate-900">Add a chapter</h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Subjects group on their own - colors and weekly goals come from Settings.
          </p>
        </div>
        <form onSubmit={handleSubmit} noValidate>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label
                htmlFor="syllabus-subject"
                className="mb-1 block text-sm font-medium text-slate-700"
              >
                Subject
              </label>
              <input
                id="syllabus-subject"
                type="text"
                list="syllabus-subjects"
                value={subject}
                onChange={(e) => {
                  setSubject(e.target.value)
                  setErrors((er) => ({ ...er, subject: undefined }))
                }}
                placeholder="e.g. Biology"
                className={`min-h-11 w-full rounded-lg border px-3 text-base text-slate-900 ${
                  errors.subject ? 'border-rose-400 bg-rose-50' : 'border-slate-300 bg-white'
                }`}
              />
              <datalist id="syllabus-subjects">
                {knownSubjects.map((s) => (
                  <option key={s} value={s} />
                ))}
              </datalist>
              {errors.subject ? (
                <p className="mt-1 text-xs text-rose-600">{errors.subject}</p>
              ) : null}
            </div>
            <div className="sm:col-span-2">
              <label
                htmlFor="syllabus-chapter"
                className="mb-1 block text-sm font-medium text-slate-700"
              >
                Chapter
              </label>
              <input
                id="syllabus-chapter"
                type="text"
                maxLength={200}
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value)
                  setErrors((er) => ({ ...er, title: undefined }))
                }}
                placeholder="e.g. Chapter 3 - Cell structure"
                className={`min-h-11 w-full rounded-lg border px-3 text-base text-slate-900 ${
                  errors.title ? 'border-rose-400 bg-rose-50' : 'border-slate-300 bg-white'
                }`}
              />
              {errors.title ? <p className="mt-1 text-xs text-rose-600">{errors.title}</p> : null}
            </div>
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button
              type="submit"
              className="min-h-11 rounded-lg bg-indigo-600 px-4 text-sm font-semibold text-white transition-colors hover:bg-indigo-700"
            >
              Add chapter
            </button>
            {errors.form ? <p className="text-xs text-rose-600">{errors.form}</p> : null}
          </div>
        </form>
      </section>

      {/* Per-subject groups, alphabetical (groupSyllabus sorts them). */}
      {syllabus.groups.map((group) => {
        const rows = orderTopics(group.topics)
        return (
          <section
            key={group.key}
            aria-label={`${group.subject} chapters`}
            className="rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200 sm:p-5"
          >
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <span
                className="h-3.5 w-3.5 shrink-0 rounded-full"
                style={{ backgroundColor: group.color }}
                aria-hidden="true"
              />
              <h2 className="text-sm font-semibold text-slate-900">{group.subject}</h2>
              <span className="rounded-full bg-indigo-50 px-3 py-1 text-xs font-medium text-indigo-700">
                {group.done} of {group.total}
              </span>
              <span className="rounded-full bg-indigo-50 px-3 py-1 text-xs font-medium text-indigo-700">
                {group.percent}%
              </span>
            </div>
            <div
              className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-slate-100"
              role="progressbar"
              aria-label={`${group.subject} chapter completion`}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={group.percent}
            >
              <div
                className="h-full rounded-full transition-[width]"
                style={{ width: `${group.percent}%`, backgroundColor: group.color }}
              />
            </div>
            {group.goalMinutes !== null && (
              <p className="mt-2 text-xs text-slate-500">
                This week: {formatMinutes(weekMinutesByKey.get(group.key) ?? 0)} of{' '}
                {formatMinutes(group.goalMinutes)} goal
              </p>
            )}
            <ul className="mt-3">
              {rows.map((topic) => (
                <li
                  key={topic.id}
                  className="flex items-start gap-3 border-t border-slate-100 py-2.5 first:border-t-0"
                >
                  <input
                    type="checkbox"
                    checked={topic.done}
                    onChange={() => toggleTopic(topic.id)}
                    style={{ accentColor: group.color }}
                    className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer"
                    aria-label={`Mark "${topic.title}" as ${topic.done ? 'not done' : 'done'}`}
                  />
                  <span
                    className={`min-w-0 flex-1 break-words text-sm ${
                      topic.done ? 'line-through text-slate-400' : 'text-slate-700'
                    }`}
                  >
                    {topic.title}
                  </span>
                  {confirmingId === topic.id ? (
                    <button
                      type="button"
                      onClick={() => confirmDelete(topic.id)}
                      className="min-h-9 shrink-0 rounded-lg bg-rose-600 px-2.5 text-xs font-semibold text-white transition-colors hover:bg-rose-700"
                    >
                      Sure?
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => armDelete(topic.id)}
                      aria-label="Delete chapter"
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
                    >
                      <TrashIcon className="h-4 w-4" />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )
      })}
    </div>
  )
}
