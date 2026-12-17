'use client'

// SessionForm (blueprint F1 + F3): ONE form used for both adding and editing.
// Inline validation messages next to each field - the exact copy from the
// shared rule table (Section 5.4); they clear the moment a value is fixed.
// A failed submit keeps every correctly entered value. No alert() dialogs.

import { useRef, useState } from 'react'
import { useStudy } from './StudyProvider'
import { validateSessionForm } from '@/lib/validation'
import type { SessionFormErrors, SessionFormValues, SessionRecord } from '@/lib/types'

const EMPTY: SessionFormValues = { date: '', subject: '', minutes: '', confidence: '' }

const CONFIDENCE_LABELS: { value: string; label: string }[] = [
  { value: '', label: 'How confident do you feel?' },
  { value: '1', label: '1 - Very unsure' },
  { value: '2', label: '2 - Shaky' },
  { value: '3', label: '3 - Getting there' },
  { value: '4', label: '4 - Confident' },
  { value: '5', label: '5 - Could teach it' },
]

interface SessionFormProps {
  /** 'add' for the quick-add/new-entry form, 'edit' when pre-filling a record. */
  mode: 'add' | 'edit'
  /** The record being edited (edit mode only). */
  record?: SessionRecord
  /** Called after a successful save (edit mode closes the form, add resets). */
  onSaved?: (mode: 'add' | 'edit') => void
  /** Called when the user cancels an edit. */
  onCancel?: () => void
}

export function SessionForm({ mode, record, onSaved, onCancel }: SessionFormProps) {
  const { addRecord, updateRecord, today, knownSubjects } = useStudy()

  const [values, setValues] = useState<SessionFormValues>(() =>
    record
      ? {
          date: record.date,
          subject: record.subject,
          minutes: String(record.minutes),
          confidence: String(record.confidence),
        }
      : { ...EMPTY, date: today }
  )
  const [errors, setErrors] = useState<SessionFormErrors>({})
  const [submitted, setSubmitted] = useState(false)
  const formRef = useRef<HTMLFormElement>(null)

  // If the record being edited changes, re-sync the form. This is the
  // React-recommended "adjust state when a prop changes" pattern: it runs
  // during render, only on an actual change, and re-renders immediately.
  const [syncedId, setSyncedId] = useState<string | null>(record?.id ?? null)
  if (mode === 'edit' && record && record.id !== syncedId) {
    setSyncedId(record.id)
    setValues({
      date: record.date,
      subject: record.subject,
      minutes: String(record.minutes),
      confidence: String(record.confidence),
    })
    setErrors({})
    setSubmitted(false)
  }

  // The minutes field must never be hidden by the phone keyboard.
  const minutesRef = useRef<HTMLInputElement>(null)

  const validate = (v: SessionFormValues): SessionFormErrors =>
    validateSessionForm(v, today)

  function setField(field: keyof SessionFormValues, value: string) {
    setValues((prev) => {
      const next = { ...prev, [field]: value }
      // Errors clear the moment the value is fixed (after first submit).
      if (submitted) setErrors(validate(next))
      return next
    })
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const found = validate(values)
    setSubmitted(true)
    setErrors(found)
    if (Object.keys(found).length > 0) return

    const result =
      mode === 'add'
        ? addRecord(values)
        : updateRecord(record!.id, values)

    if (!result.ok) {
      setErrors(result.errors ?? {})
      return
    }
    if (mode === 'add') {
      // Keep the date (most sessions are logged for today) but reset the rest.
      setValues({ ...EMPTY, date: today })
      setSubmitted(false)
      setErrors({})
    }
    onSaved?.(mode)
  }

  const heading = mode === 'edit' ? 'Edit study session' : 'Log a study session'

  return (
    <form
      ref={formRef}
      onSubmit={handleSubmit}
      noValidate
      className="rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200 sm:p-5"
      aria-label={heading}
    >
      {mode === 'edit' && (
        <p className="mb-3 text-sm font-medium text-slate-500">
          Editing a saved session - dashboard, chart, progress and alerts update the moment you save.
        </p>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor={`subject-${mode}`} className="mb-1 block text-sm font-medium text-slate-700">
            Subject
          </label>
          <input
            id={`subject-${mode}`}
            type="text"
            autoComplete="off"
            list="known-subjects"
            value={values.subject}
            onChange={(e) => setField('subject', e.target.value)}
            aria-invalid={Boolean(errors.subject)}
            aria-describedby={errors.subject ? `subject-${mode}-error` : undefined}
            placeholder="e.g. Maths"
            className={`min-h-11 w-full rounded-lg border px-3 text-base text-slate-900 ${
              errors.subject
                ? 'border-rose-400 bg-rose-50'
                : 'border-slate-300 bg-white'
            }`}
          />
          <datalist id="known-subjects">
            {knownSubjects.map((s) => (
              <option key={s} value={s} />
            ))}
          </datalist>
          {errors.subject && (
            <p id={`subject-${mode}-error`} className="mt-1 text-sm text-rose-600">
              {errors.subject}
            </p>
          )}
        </div>

        <div>
          <label htmlFor={`date-${mode}`} className="mb-1 block text-sm font-medium text-slate-700">
            Date
          </label>
          <input
            id={`date-${mode}`}
            type="date"
            value={values.date}
            max={today}
            onChange={(e) => setField('date', e.target.value)}
            aria-invalid={Boolean(errors.date)}
            aria-describedby={errors.date ? `date-${mode}-error` : undefined}
            className={`min-h-11 w-full rounded-lg border px-3 text-base text-slate-900 ${
              errors.date ? 'border-rose-400 bg-rose-50' : 'border-slate-300 bg-white'
            }`}
          />
          {errors.date && (
            <p id={`date-${mode}-error`} className="mt-1 text-sm text-rose-600">
              {errors.date}
            </p>
          )}
        </div>

        <div>
          <label htmlFor={`minutes-${mode}`} className="mb-1 block text-sm font-medium text-slate-700">
            Minutes studied
          </label>
          <input
            id={`minutes-${mode}`}
            ref={minutesRef}
            type="number"
            inputMode="numeric"
            min={1}
            step={1}
            value={values.minutes}
            onFocus={() => minutesRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })}
            onChange={(e) => setField('minutes', e.target.value)}
            aria-invalid={Boolean(errors.minutes)}
            aria-describedby={errors.minutes ? `minutes-${mode}-error` : undefined}
            placeholder="e.g. 45"
            className={`min-h-11 w-full rounded-lg border px-3 text-base text-slate-900 ${
              errors.minutes ? 'border-rose-400 bg-rose-50' : 'border-slate-300 bg-white'
            }`}
          />
          {errors.minutes && (
            <p id={`minutes-${mode}-error`} className="mt-1 text-sm text-rose-600">
              {errors.minutes}
            </p>
          )}
        </div>

        <div>
          <label htmlFor={`confidence-${mode}`} className="mb-1 block text-sm font-medium text-slate-700">
            Confidence
          </label>
          <select
            id={`confidence-${mode}`}
            value={values.confidence}
            onChange={(e) => setField('confidence', e.target.value)}
            aria-invalid={Boolean(errors.confidence)}
            aria-describedby={errors.confidence ? `confidence-${mode}-error` : undefined}
            className={`min-h-11 w-full rounded-lg border px-3 text-base text-slate-900 ${
              errors.confidence ? 'border-rose-400 bg-rose-50' : 'border-slate-300 bg-white'
            }`}
          >
            {CONFIDENCE_LABELS.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
          {errors.confidence && (
            <p id={`confidence-${mode}-error`} className="mt-1 text-sm text-rose-600">
              {errors.confidence}
            </p>
          )}
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button
          type="submit"
          className="min-h-11 rounded-lg bg-indigo-600 px-5 text-base font-semibold text-white transition-colors hover:bg-indigo-700"
        >
          {mode === 'edit' ? 'Save changes' : 'Add session'}
        </button>
        {mode === 'edit' && (
          <button
            type="button"
            onClick={onCancel}
            className="min-h-11 rounded-lg border border-slate-300 bg-white px-5 text-base font-medium text-slate-700 transition-colors hover:bg-slate-50"
          >
            Cancel
          </button>
          )}
        <span className="hidden text-xs text-slate-400 sm:inline">All four fields are required.</span>
      </div>
    </form>
  )
}
