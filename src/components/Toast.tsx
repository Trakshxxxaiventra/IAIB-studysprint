'use client'

// Toast system (Pro tier): one small provider mounted in the layout gives the
// whole app consistent non-blocking feedback - "Session deleted", "Card kept
// in deck", "Backup saved" - with an optional ACTION (the Undo hook): the
// action runs a provider mutation (restoreRecord / restoreCard / replaceAll),
// so undoing a delete is a real, validated write, never a UI hack.
//
// Toasts are pure chrome: no data lives here, nothing derives from them.

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react'

export type ToastTone = 'success' | 'info' | 'error'

export interface ToastAction {
  label: string
  run: () => void
}

export interface ToastOptions {
  message: string
  tone?: ToastTone
  action?: ToastAction
  /** ms before auto-dismiss; defaults by tone (errors live longer). */
  durationMs?: number
}

interface ActiveToast extends ToastOptions {
  id: number
  tone: ToastTone
  durationMs: number
}

interface ToastContextValue {
  showToast: (options: ToastOptions) => void
}

const ToastContext = createContext<ToastContextValue | null>(null)

const MAX_VISIBLE = 3

function defaultDuration(tone: ToastTone, hasAction: boolean): number {
  if (hasAction) return 8000
  return tone === 'error' ? 8000 : 5000
}

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ActiveToast[]>([])
  const nextId = useRef(1)
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>>())

  const dismiss = useCallback((id: number) => {
    setToasts((current) => current.filter((t) => t.id !== id))
    const timer = timers.current.get(id)
    if (timer) {
      clearTimeout(timer)
      timers.current.delete(id)
    }
  }, [])

  const showToast = useCallback(
    (options: ToastOptions) => {
      const tone: ToastTone = options.tone ?? 'success'
      const toast: ActiveToast = {
        id: nextId.current++,
        message: options.message,
        tone,
        action: options.action,
        durationMs: options.durationMs ?? defaultDuration(tone, Boolean(options.action)),
      }
      // Cap the stack: the newest toast always lands on top.
      setToasts((current) => [toast, ...current].slice(0, MAX_VISIBLE))
      const timer = setTimeout(() => dismiss(toast.id), toast.durationMs)
      timers.current.set(toast.id, timer)
    },
    [dismiss]
  )

  useEffect(() => {
    const map = timers.current
    return () => {
      for (const timer of map.values()) clearTimeout(timer)
      map.clear()
    }
  }, [])

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      {/* Live region: announcements without stealing focus. */}
      <div
        aria-live="polite"
        aria-atomic="false"
        className="pointer-events-none fixed inset-x-0 bottom-20 z-50 flex flex-col items-center gap-2 px-4 md:bottom-6 print:hidden"
      >
        {toasts.map((toast) => (
          <div
            key={toast.id}
            role={toast.tone === 'error' ? 'alert' : 'status'}
            className="pointer-events-auto flex w-full max-w-md items-center gap-3 rounded-xl bg-indigo-950/95 px-4 py-3 text-sm text-white shadow-lg ring-1 ring-indigo-400/30 backdrop-blur"
          >
            <span
              aria-hidden="true"
              className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                toast.tone === 'error'
                  ? 'bg-rose-500/25 text-rose-200'
                  : toast.tone === 'info'
                    ? 'bg-sky-500/25 text-sky-200'
                    : 'bg-emerald-500/25 text-emerald-200'
              }`}
            >
              {toast.tone === 'error' ? '!' : toast.tone === 'info' ? 'i' : '✓'}
            </span>
            <p className="min-w-0 flex-1">{toast.message}</p>
            {toast.action && (
              <button
                type="button"
                onClick={() => {
                  toast.action?.run()
                  dismiss(toast.id)
                }}
                className="shrink-0 rounded-lg bg-white/10 px-3 py-1.5 text-xs font-semibold text-white ring-1 ring-white/25 transition-colors hover:bg-white/20"
              >
                {toast.action.label}
              </button>
            )}
            <button
              type="button"
              onClick={() => dismiss(toast.id)}
              aria-label="Dismiss notification"
              className="shrink-0 rounded-lg px-1.5 py-1 text-xs text-white/60 transition-colors hover:text-white"
            >
              ✕
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  )
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext)
  if (!ctx) throw new Error('useToast must be used inside ToastProvider')
  return ctx
}
