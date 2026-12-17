'use client'

// Route-level error boundary (Pro tier): if any page throws during render,
// the user gets a calm, on-brand page with a real reset action instead of the
// Next.js crash screen. Local data is untouched by a render error - it lives in
// localStorage, not in React state.

import { BoltIcon } from '@/components/Icons'

export default function RouteError({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3 text-center">
      <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600">
        <BoltIcon className="h-7 w-7" />
      </span>
      <h1 className="text-xl font-semibold text-slate-900">Something tripped mid-sprint</h1>
      <p className="max-w-md text-sm text-slate-500">
        A page failed to render - your saved sessions, cards and settings are safe in this
        browser. Try again; if it keeps happening, reload the app.
      </p>
      {error.digest && (
        <p className="text-xs text-slate-400">Reference: {error.digest}</p>
      )}
      <div className="mt-1 flex gap-2">
        <button
          type="button"
          onClick={reset}
          className="min-h-11 rounded-lg bg-indigo-600 px-5 text-sm font-semibold text-white transition-colors hover:bg-indigo-700"
        >
          Try again
        </button>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="min-h-11 rounded-lg border border-slate-300 bg-white px-5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50"
        >
          Reload the app
        </button>
      </div>
    </div>
  )
}
