'use client'

// Focus (Pro tier): the Pomodoro work-study timer. One circular countdown,
// three presets, and the payoff that makes it a tracker feature rather than a
// kitchen timer: a finished work block LOGS ITSELF as a study session
// (subject + minutes + confidence, through the same validated addRecord path
// the form uses), so focus time shows up on the dashboard, the chart, the
// streak and the XP bar with zero extra taps.
//
// The timer state lives in a tiny external store over localStorage (the same
// idiom as the study data): timestamp-anchored (endAt, never "tick 1500
// times"), so a refresh mid-block restores to the exact remaining time and a
// block that finished in a closed tab still logs itself on the next tick -
// dated to the moment it actually ended. Everything pure lives in lib/timer.ts
// and is unit-tested; this file is presentation + glue.
//
// Two comfort features ride on top without touching that machine: a
// fullscreen Zen-mode countdown overlay, and a synthesized rain ambience
// (looped brown noise through a lowpass - no audio assets, no schema changes).

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { useStudy } from '@/components/StudyProvider'
import {
  deserialize,
  formatClock,
  nextBreakMode,
  pause,
  progressPercent,
  remainingMs,
  resume,
  serialize,
  startBreak,
  startWork,
  TIMER_STORAGE_KEY,
  totalMs,
  type TimerSnapshot,
} from '@/lib/timer'
import { ArrowPathIcon, BellIcon, ForwardIcon, PauseIcon, PlayIcon, TimerIcon } from '@/components/Icons'
import { formatMinutes } from '@/lib/format'
import { getBreakMinutes, getFocusMinutes, MESSAGES } from '@/lib/validation'

const PRESETS = [
  { label: 'Classic 25/5', work: 25, break: 5 },
  { label: 'Long 50/10', work: 50, break: 10 },
  { label: 'Short 15/3', work: 15, break: 3 },
] as const

/** A work block that finished while the tab was closed (logged on the next tick). */
interface PendingLog {
  endAt: number
  subject: string
  minutes: number
  confidence: number
}

interface TimerRun {
  snapshot: TimerSnapshot | null
  pendingLog: PendingLog | null
}

const EMPTY_RUN: TimerRun = { snapshot: null, pendingLog: null }

// ---- the timer external store: one localStorage key, explicit notifications ----

let timerRun: TimerRun | null = null
const timerListeners = new Set<() => void>()

function restoreTimerRun(): TimerRun {
  if (timerRun === null) {
    const restored = deserialize(window.localStorage.getItem(TIMER_STORAGE_KEY))
    const now = Date.now()
    if (restored && restored.pausedRemainingMs === null && restored.endAt <= now) {
      // The block ended while the tab was closed.
      window.localStorage.removeItem(TIMER_STORAGE_KEY)
      timerRun =
        restored.mode === 'work'
          ? {
              snapshot: null,
              pendingLog: {
                endAt: restored.endAt,
                subject: restored.subject,
                minutes: restored.workMinutes,
                confidence: restored.confidence,
              },
            }
          : { snapshot: null, pendingLog: null }
    } else {
      timerRun = { snapshot: restored, pendingLog: null }
    }
  }
  return timerRun
}

function getTimerSnapshot(): TimerRun {
  return restoreTimerRun()
}

function getServerTimerSnapshot(): TimerRun {
  return EMPTY_RUN
}

function subscribeTimer(callback: () => void): () => void {
  timerListeners.add(callback)
  // Cross-tab sync (Pro tier): another tab's timer writes the same key; the
  // storage event only fires in OTHER tabs, so dropping the cache here and
  // notifying can never loop. This tab's own writes never hit this listener.
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === TIMER_STORAGE_KEY) {
      timerRun = null
      callback()
    }
  }
  window.addEventListener('storage', onStorage)
  return () => {
    timerListeners.delete(callback)
    window.removeEventListener('storage', onStorage)
  }
}

function notifyTimer(): void {
  for (const listener of timerListeners) listener()
}

function setTimerRun(next: TimerRun): void {
  timerRun = next
  if (next.snapshot === null) {
    window.localStorage.removeItem(TIMER_STORAGE_KEY)
  } else {
    const raw = serialize(next.snapshot)
    if (raw !== null) window.localStorage.setItem(TIMER_STORAGE_KEY, raw)
  }
  notifyTimer()
}

/** Local 'YYYY-MM-DD' from an epoch (never UTC - the blueprint's date rule). */
function localDate(epoch: number): string {
  return new Date(epoch).toLocaleDateString('en-CA')
}

// ---- completion chime (Pro tier): a tiny WebAudio two-tone beep, no assets ----

let chimeCtx: AudioContext | null = null

/** Must run inside a user gesture (Start) so autoplay policies let it play. */
function unlockAudio(): void {
  try {
    const Ctor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Ctor) return
    chimeCtx = chimeCtx ?? new Ctor()
    if (chimeCtx.state === 'suspended') void chimeCtx.resume()
  } catch {
    chimeCtx = null
  }
}

function playChime(kind: 'work' | 'break'): void {
  try {
    if (!chimeCtx) return
    const ctx = chimeCtx
    if (ctx.state === 'suspended') void ctx.resume()
    const start = ctx.currentTime
    // Work block done: descending "well earned" tone; break over: ascending "go".
    const notes = kind === 'work' ? [880, 587] : [523, 784]
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.value = freq
      const t0 = start + i * 0.22
      gain.gain.setValueAtTime(0.0001, t0)
      gain.gain.exponentialRampToValueAtTime(0.18, t0 + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.5)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(t0)
      osc.stop(t0 + 0.55)
    })
  } catch {
    // Audio unavailable: the visual completion state is the fallback.
  }
}

function notifyDesktop(title: string, body: string): void {
  try {
    if (typeof window === 'undefined' || !('Notification' in window)) return
    if (Notification.permission !== 'granted') return
    new Notification(title, { body, icon: '/icon-192.png' })
  } catch {
    // Notifications unsupported/blocked: silently skip.
  }
}

export default function FocusPage() {
  const { hydrated, dashboard, knownSubjects, addRecord, setFocusPrefs, data } = useStudy()

  const savedFocus = getFocusMinutes(data.settings)
  const savedBreak = getBreakMinutes(data.settings)

  const [workMinutes, setWorkMinutes] = useState(savedFocus)
  const [breakMinutes, setBreakMinutes] = useState(savedBreak)
  const [subject, setSubject] = useState('')
  const [confidence, setConfidence] = useState('3')
  const [subjectError, setSubjectError] = useState<string | null>(null)
  const [prefError, setPrefError] = useState<string | null>(null)
  const [loggedFlash, setLoggedFlash] = useState<string | null>(null)
  // 0 during prerender (a stable value - Next's cacheComponents forbids
  // Date.now() in a client component render); the tick and the controls set
  // the real clock immediately after hydration.
  const [now, setNow] = useState(0)
  // Desktop-notification permission state (Pro tier), synced after mount.
  const [notifyPermission, setNotifyPermission] = useState<
    'unsupported' | 'default' | 'granted' | 'denied'
  >('default')
  // Zen mode (Pro tier): a chrome-free countdown overlay. It renders as the
  // last child of the page root, which is also the element sent fullscreen,
  // so the fullscreen view contains exactly zen.
  const [zen, setZen] = useState(false)
  const zenContainerRef = useRef<HTMLDivElement | null>(null)
  // Rain ambience (Pro tier): a brown-noise loop owned by this component
  // alone - closing the chime's shared AudioContext would mute the chime.
  const [rainOn, setRainOn] = useState(false)
  const rainCtxRef = useRef<AudioContext | null>(null)
  const rainSourceRef = useRef<AudioBufferSourceNode | null>(null)

  const run = useSyncExternalStore(subscribeTimer, getTimerSnapshot, getServerTimerSnapshot)
  const snapshot = run.snapshot

  useEffect(() => {
    // Deferred one tick so permission reads land in an async callback, not a
    // synchronous effect write.
    const timer = setTimeout(() => {
      if (typeof window === 'undefined' || !('Notification' in window)) {
        setNotifyPermission('unsupported')
      } else {
        setNotifyPermission(Notification.permission)
      }
    }, 0)
    return () => clearTimeout(timer)
  }, [])

  async function requestNotifications() {
    if (typeof window === 'undefined' || !('Notification' in window)) return
    try {
      const result = await Notification.requestPermission()
      setNotifyPermission(result)
    } catch {
      // The browser refuses: the in-app flash remains the fallback.
    }
  }

  // The tick needs the latest addRecord (its identity changes per commit) -
  // kept in a ref; plain assignment, no cascading state.
  const addRecordRef = useRef(addRecord)
  useEffect(() => {
    addRecordRef.current = addRecord
  })

  const clearFlash = useCallback(() => {
    setLoggedFlash(null)
  }, [])

  /** Log one finished work block through the SAME validated path as the form. */
  const logWorkBlock = useCallback((block: PendingLog, whileAway: boolean): boolean => {
    const result = addRecordRef.current(
      {
        date: localDate(block.endAt),
        subject: block.subject,
        minutes: String(block.minutes),
        confidence: String(block.confidence),
      },
      'timer'
    )
    if (result.ok) {
      setLoggedFlash(
        whileAway
          ? `${block.minutes} minutes of ${block.subject} finished while the tab was closed - logged for you.`
          : `${block.minutes} minutes of ${block.subject} logged.`
      )
    }
    return result.ok
  }, [])

  // ---- rain ambience (Pro tier): synthesized, so there are no audio assets ----

  /** Stop the loop and release the AudioContext this feature owns. */
  const stopRain = useCallback(() => {
    const source = rainSourceRef.current
    rainSourceRef.current = null
    if (source) {
      try {
        source.stop()
      } catch {
        // Already stopped.
      }
      try {
        source.disconnect()
      } catch {
        // Already detached.
      }
    }
    const ctx = rainCtxRef.current
    rainCtxRef.current = null
    if (ctx) {
      try {
        const closed = ctx.close()
        if (closed) void closed.catch(() => { /* already closed */ })
      } catch {
        // close() unsupported: the context is garbage-collected either way.
      }
    }
  }, [])

  function handleToggleRain() {
    if (rainOn) {
      stopRain()
      setRainOn(false)
      return
    }
    try {
      // Created inside this click so autoplay policies let it play.
      const Ctor =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      if (!Ctor) return
      const ctx = rainCtxRef.current ?? new Ctor()
      rainCtxRef.current = ctx
      if (ctx.state === 'suspended') void ctx.resume()
      if (rainSourceRef.current === null) {
        // ~2s of brown noise (leaky-integrated white noise, clamped), looped
        // through a lowpass so it reads as steady rain rather than static.
        const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 2), ctx.sampleRate)
        const samples = buffer.getChannelData(0)
        let integrated = 0
        for (let i = 0; i < samples.length; i++) {
          const white = Math.random() * 2 - 1
          integrated = (integrated + 0.02 * white) / 1.02
          samples[i] = Math.max(-1, Math.min(1, integrated * 3.5))
        }
        const source = ctx.createBufferSource()
        source.buffer = buffer
        source.loop = true
        const filter = ctx.createBiquadFilter()
        filter.type = 'lowpass'
        filter.frequency.value = 420
        const gain = ctx.createGain()
        gain.gain.value = 0.12
        source.connect(filter)
        filter.connect(gain)
        gain.connect(ctx.destination)
        source.start()
        rainSourceRef.current = source
      }
      setRainOn(true)
    } catch {
      // Audio unavailable: the toggle simply stays off.
    }
  }

  // Unmount must silence the rain even if the toggle was left on. The loop
  // is never tied to the timer, so work/break transitions leave it playing.
  useEffect(() => {
    return () => stopRain()
  }, [stopRain])

  // ---- the tick: 250ms; runs while a block is active or a log is pending ----
  useEffect(() => {
    if (run.snapshot === null && run.pendingLog === null) return
    const interval = setInterval(() => {
      setNow(Date.now())
      const current = getTimerSnapshot()

      // 1) A block that finished while the tab was closed: log it once.
      if (current.pendingLog !== null) {
        logWorkBlock(current.pendingLog, true)
        setTimerRun({ snapshot: current.snapshot, pendingLog: null })
        return
      }

      const s = current.snapshot
      if (!s || s.pausedRemainingMs !== null) return
      if (remainingMs(s, Date.now()) > 0) return

      // 2) A live block just reached zero.
      if (s.mode === 'work') {
        logWorkBlock(
          {
            endAt: s.endAt,
            subject: s.subject,
            minutes: s.workMinutes,
            confidence: s.confidence,
          },
          false
        )
        playChime('work')
        notifyDesktop(
          'Focus block complete',
          `${s.workMinutes} minutes of ${s.subject} logged - take a break.`
        )
        const cycles = s.cycles + 1
        setTimerRun({ snapshot: { ...startBreak(s, nextBreakMode(cycles), Date.now()), cycles }, pendingLog: null })
      } else {
        // Breaks end quietly; offer the next work block.
        playChime('break')
        notifyDesktop('Break over', 'Ready for the next focus block?')
        setTimerRun({ snapshot: null, pendingLog: null })
      }
    }, 250)
    return () => clearInterval(interval)
  }, [run.snapshot, run.pendingLog, logWorkBlock])

  // ---- controls (event handlers - mutations are always user-timed) ----

  // The handlers the keyboard listener calls get stable useCallback
  // identities so that effect can declare real dependencies and stop
  // re-subscribing every render without going stale on what you typed.
  const handleStart = useCallback(() => {
    const trimmed = subject.trim()
    if (!trimmed) {
      setSubjectError(MESSAGES.SUBJECT_REQUIRED)
      return
    }
    setSubjectError(null)
    clearFlash()
    unlockAudio()
    setTimerRun({
      snapshot: startWork({
        subject: trimmed,
        confidence: Number(confidence),
        workMinutes,
        breakMinutes,
        cycles: 0,
        now: Date.now(),
      }),
      pendingLog: null,
    })
    setNow(Date.now())
  }, [subject, confidence, workMinutes, breakMinutes, clearFlash])

  const handlePauseResume = useCallback(() => {
    if (!snapshot) return
    setTimerRun({
      snapshot:
        snapshot.pausedRemainingMs === null
          ? pause(snapshot, Date.now())
          : resume(snapshot, Date.now()),
      pendingLog: null,
    })
    setNow(Date.now())
  }, [snapshot])

  function handleReset() {
    setTimerRun({ snapshot: null, pendingLog: null })
    clearFlash()
  }

  const handleSkipBreak = useCallback(() => {
    if (!snapshot || snapshot.mode === 'work') return
    setTimerRun({ snapshot: null, pendingLog: null })
  }, [snapshot])

  function handleStartBreak() {
    if (!snapshot || snapshot.mode !== 'work') return
    setTimerRun({
      snapshot: startBreak(snapshot, nextBreakMode(snapshot.cycles), Date.now()),
      pendingLog: null,
    })
    setNow(Date.now())
  }

  function applyPreset(work: number, brk: number) {
    setWorkMinutes(work)
    setBreakMinutes(brk)
    const result = setFocusPrefs(work, brk)
    if (!result.ok && result.error) setPrefError(result.error)
    else setPrefError(null)
  }

  // ---- zen mode: fullscreen the page root, then cover it with the countdown ----

  function handleEnterZen() {
    // The overlay shows whether or not fullscreen is granted - some browsers
    // and embedders refuse element fullscreen outright.
    try {
      const request = zenContainerRef.current?.requestFullscreen()
      if (request) void request.catch(() => { /* refused; zen still shows */ })
    } catch {
      // requestFullscreen unavailable: the overlay alone is enough.
    }
    setZen(true)
  }

  const handleExitZen = useCallback(() => {
    setZen(false)
    try {
      if (document.fullscreenElement !== null) {
        const exit = document.exitFullscreen()
        if (exit) void exit.catch(() => { /* already leaving fullscreen */ })
      }
    } catch {
      // exitFullscreen unavailable: the overlay still closes on its own.
    }
  }, [])

  // ---- derived view state ----
  const running = snapshot !== null && snapshot.pausedRemainingMs === null
  const paused = snapshot !== null && snapshot.pausedRemainingMs !== null
  const mode = snapshot?.mode ?? 'idle'
  // Clamped: before the first tick lands, `now` can still be 0 - the clock
  // then shows the full block instead of a garbage epoch countdown.
  const remaining = snapshot ? Math.min(remainingMs(snapshot, now), totalMs(snapshot)) : 0
  const clock = snapshot ? formatClock(remaining) : formatClock(workMinutes * 60_000)
  const percent = snapshot ? progressPercent(snapshot, now) : 0
  const onBreak = mode === 'break' || mode === 'long-break'

  // ---- tab-title countdown (Pro tier): the clock follows you into the tab ----
  const titleClock = formatClock(remaining)
  const titleLabel =
    mode === 'work' ? 'Focus' : mode === 'break' ? 'Break' : mode === 'long-break' ? 'Long break' : ''
  useEffect(() => {
    if (!snapshot || !titleLabel) {
      document.title = 'StudySprint — Know where your study time goes'
      return
    }
    document.title =
      snapshot.pausedRemainingMs !== null
        ? `${titleClock} paused · ${titleLabel} — StudySprint`
        : `${titleClock} · ${titleLabel} — StudySprint`
    return () => {
      document.title = 'StudySprint — Know where your study time goes'
    }
  }, [snapshot, titleClock, titleLabel])

  // Leaving fullscreen (Esc included) must take the zen overlay with it.
  useEffect(() => {
    if (!zen) return
    function onFullscreenChange() {
      if (document.fullscreenElement === null) setZen(false)
    }
    document.addEventListener('fullscreenchange', onFullscreenChange)
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange)
  }, [zen])

  // ---- keyboard: Space start/pause, S skip break, Esc leaves zen - never while typing ----
  useEffect(() => {
    if (!hydrated) return
    function onKeyDown(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return
      if (event.key === 'Escape' && zen) {
        event.preventDefault()
        handleExitZen()
        return
      }
      if (event.key === ' ') {
        event.preventDefault()
        if (snapshot === null) handleStart()
        else handlePauseResume()
      } else if (event.key.toLowerCase() === 's' && snapshot !== null && onBreak) {
        event.preventDefault()
        handleSkipBreak()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [hydrated, zen, snapshot, onBreak, handleStart, handlePauseResume, handleSkipBreak, handleExitZen])

  const todayMinutes = useMemo(() => {
    return dashboard.sortedRecords
      .filter((r) => r.date === dashboard.today)
      .reduce((sum, r) => sum + r.minutes, 0)
  }, [dashboard.sortedRecords, dashboard.today])

  // Ring geometry: r=120, full circumference = 2*pi*r.
  const RADIUS = 120
  const CIRCUMFERENCE = 2 * Math.PI * RADIUS
  const dashOffset = CIRCUMFERENCE * (1 - percent / 100)

  const ringColor = onBreak ? '#059669' : '#4f46e5'
  const modeLabel =
    mode === 'work'
      ? 'Focus block'
      : mode === 'break'
        ? 'Short break'
        : mode === 'long-break'
          ? 'Long break - you earned it'
          : 'Ready when you are'
  // Zen overlay label: the same words the tab title uses, plus an idle fallback
  // for the rare case a break ends while you are still in zen.
  const zenLabel = titleLabel || 'Ready when you are'

  if (!hydrated) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <p className="text-sm text-slate-500">Loading your focus timer...</p>
      </div>
    )
  }

  return (
    <div ref={zenContainerRef} className="space-y-4">
      <div className="hidden md:block">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Focus</h1>
        <p className="mt-1 text-sm text-slate-500">
          A Pomodoro-style work block that logs itself as a study session the moment it
          finishes - it survives a refresh, and even a block completed in a closed tab counts.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-5">
        {/* ---- the timer ---- */}
        <section className="rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200 sm:p-6 lg:col-span-3">
          <div className="relative mx-auto flex h-64 w-64 items-center justify-center sm:h-72 sm:w-72">
            <svg viewBox="0 0 280 280" className="absolute inset-0 h-full w-full -rotate-90" aria-hidden="true">
              <circle cx="140" cy="140" r={RADIUS} fill="none" stroke="#e2e8f0" strokeWidth="14" className="stroke-slate-200" />
              <circle
                cx="140"
                cy="140"
                r={RADIUS}
                fill="none"
                stroke={ringColor}
                strokeWidth="14"
                strokeLinecap="round"
                strokeDasharray={CIRCUMFERENCE}
                strokeDashoffset={dashOffset}
                style={{ transition: 'stroke-dashoffset 0.25s linear' }}
              />
            </svg>
            <div className="flex flex-col items-center" role="timer">
              <span className="text-5xl font-bold tabular-nums tracking-tight text-slate-900 sm:text-6xl">
                {clock}
              </span>
              <span className="mt-1 text-sm font-medium text-slate-500">{modeLabel}</span>
              {snapshot && (
                <span className="mt-0.5 max-w-48 truncate text-center text-xs text-slate-400">
                  {snapshot.subject}
                </span>
              )}
            </div>
          </div>

          {/* cycle dots: 4 work blocks -> long break */}
          {snapshot && (
            <div className="mt-2 flex justify-center gap-1.5" aria-label="Work blocks this run">
              {[0, 1, 2, 3].map((i) => (
                <span
                  key={i}
                  className={`h-2.5 w-2.5 rounded-full ${
                    i < snapshot.cycles % 4 || (snapshot.cycles > 0 && snapshot.cycles % 4 === 0)
                      ? 'bg-indigo-600'
                      : 'bg-slate-200'
                  }`}
                />
              ))}
            </div>
          )}

          <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
            {!snapshot && (
              <button
                type="button"
                onClick={handleStart}
                className="flex min-h-11 items-center gap-2 rounded-lg bg-indigo-600 px-5 text-sm font-semibold text-white transition-colors hover:bg-indigo-700"
              >
                <PlayIcon className="h-4 w-4" />
                Start {workMinutes}-minute block
              </button>
            )}
            {running && (
              <>
                <button
                  type="button"
                  onClick={handlePauseResume}
                  className="flex min-h-11 items-center gap-2 rounded-lg bg-indigo-600 px-5 text-sm font-semibold text-white hover:bg-indigo-700"
                >
                  <PauseIcon className="h-4 w-4" />
                  Pause
                </button>
                {snapshot.mode === 'work' && (
                  <button
                    type="button"
                    onClick={handleStartBreak}
                    className="flex min-h-11 items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <ForwardIcon className="h-4 w-4" />
                    Take break now
                  </button>
                )}
              </>
            )}
            {paused && (
              <button
                type="button"
                onClick={handlePauseResume}
                className="flex min-h-11 items-center gap-2 rounded-lg bg-indigo-600 px-5 text-sm font-semibold text-white hover:bg-indigo-700"
              >
                <PlayIcon className="h-4 w-4" />
                Resume
              </button>
            )}
            {onBreak && (
              <button
                type="button"
                onClick={handleSkipBreak}
                className="flex min-h-11 items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                <ForwardIcon className="h-4 w-4" />
                Skip break
              </button>
            )}
            {snapshot && (
              <button
                type="button"
                onClick={handleReset}
                className="flex min-h-11 items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                <ArrowPathIcon className="h-4 w-4" />
                Reset
              </button>
            )}
            {snapshot && (
              <button
                type="button"
                onClick={handleEnterZen}
                className="flex min-h-11 items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Zen mode
              </button>
            )}
            <button
              type="button"
              onClick={handleToggleRain}
              aria-pressed={rainOn}
              className="flex min-h-11 items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              {rainOn ? 'Rain off' : 'Rain on'}
            </button>
          </div>
          <p className="mt-2 text-center text-xs text-slate-400">
            Shortcuts: <kbd className="rounded border border-slate-200 bg-slate-50 px-1">Space</kbd> start / pause ·{' '}
            <kbd className="rounded border border-slate-200 bg-slate-50 px-1">S</kbd> skip break
          </p>

          {loggedFlash && (
            <p
              role="status"
              className="mx-auto mt-3 w-fit rounded-full bg-emerald-50 px-3 py-1 text-sm font-medium text-emerald-700"
            >
              {loggedFlash} Dashboard, streak and XP updated.
            </p>
          )}
        </section>

        {/* ---- setup ---- */}
        <div className="space-y-4 lg:col-span-2">
          <section className="rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200 sm:p-5">
            <div className="mb-3 flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
                <TimerIcon className="h-5 w-5" />
              </span>
              <div>
                <h3 className="text-sm font-semibold text-slate-900">Block setup</h3>
                <p className="text-xs text-slate-500">
                  What will you study, and how confident do you feel about it?
                </p>
              </div>
            </div>

            <label htmlFor="focus-subject" className="mb-1 block text-sm font-medium text-slate-700">
              Subject
            </label>
            <input
              id="focus-subject"
              type="text"
              list="focus-subjects"
              value={subject}
              onChange={(e) => {
                setSubject(e.target.value)
                if (e.target.value.trim()) setSubjectError(null)
              }}
              placeholder="e.g. Science"
              disabled={snapshot !== null}
              className={`min-h-11 w-full rounded-lg border px-3 text-base text-slate-900 ${
                subjectError ? 'border-rose-400 bg-rose-50' : 'border-slate-300 bg-white'
              } ${snapshot ? 'opacity-70' : ''}`}
            />
            <datalist id="focus-subjects">
              {knownSubjects.map((s) => (
                <option key={s} value={s} />
              ))}
            </datalist>
            {subjectError && (
              <p className="mt-1 text-sm text-rose-600">{subjectError}</p>
            )}

            <label htmlFor="focus-confidence" className="mb-1 mt-3 block text-sm font-medium text-slate-700">
              Confidence after this block (1-5)
            </label>
            <select
              id="focus-confidence"
              value={confidence}
              onChange={(e) => setConfidence(e.target.value)}
              disabled={snapshot !== null}
              className="min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-base text-slate-900 disabled:opacity-70"
            >
              {[1, 2, 3, 4, 5].map((n) => (
                <option key={n} value={String(n)}>
                  {n} {n === 1 ? '(shaky)' : n === 5 ? '(solid)' : ''}
                </option>
              ))}
            </select>
            <p className="mt-2 text-xs text-slate-500">
              The block logs itself with this subject and confidence the second it finishes.
            </p>
            {notifyPermission === 'unsupported' ? (
              <p className="mt-2 text-xs text-slate-400">
                Desktop notifications are not supported in this browser - the in-app flash and
                chime still fire.
              </p>
            ) : notifyPermission === 'granted' ? (
              <p className="mt-2 flex items-center gap-1.5 text-xs font-medium text-emerald-600">
                <BellIcon className="h-3.5 w-3.5" /> Desktop notifications are on.
              </p>
            ) : (
              <button
                type="button"
                onClick={() => void requestNotifications()}
                disabled={notifyPermission === 'denied'}
                className="mt-2 min-h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {notifyPermission === 'denied'
                  ? 'Notifications blocked by the browser - the chime still plays'
                  : 'Enable desktop notifications'}
              </button>
            )}
          </section>

          <section className="rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200 sm:p-5">
            <h3 className="text-sm font-semibold text-slate-900">Presets</h3>
            <p className="mt-0.5 text-xs text-slate-500">
              Saved to Settings; every 4th block earns a 15-minute long break.
            </p>
            <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
              {PRESETS.map((p) => {
                const active = workMinutes === p.work && breakMinutes === p.break
                return (
                  <button
                    key={p.label}
                    type="button"
                    disabled={snapshot !== null}
                    onClick={() => applyPreset(p.work, p.break)}
                    className={`min-h-11 rounded-lg border px-3 text-sm font-medium transition-colors disabled:opacity-50 ${
                      active
                        ? 'border-indigo-600 bg-indigo-600 text-white'
                        : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {p.label}
                  </button>
                )
              })}
            </div>
            {prefError && <p className="mt-2 text-sm text-rose-600">{prefError}</p>}
            <p className="mt-2 text-xs text-slate-500">
              Current defaults: {savedFocus} min focus / {savedBreak} min break. Logged today:{' '}
              <span className="font-semibold text-slate-700">{formatMinutes(todayMinutes)}</span>.
            </p>
          </section>
        </div>
      </div>

      {/* ---- zen mode: fullscreen countdown; chime and auto-log keep running ---- */}
      {zen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Zen mode"
          className="fixed inset-0 z-50 overflow-y-auto bg-slate-900"
        >
          <div className="flex min-h-full flex-col items-center justify-center gap-5 p-6">
            <p className="text-xs font-semibold uppercase tracking-widest text-slate-400">
              {zenLabel}
            </p>
            <div className="relative flex h-72 w-72 items-center justify-center sm:h-96 sm:w-96">
              <svg
                viewBox="0 0 280 280"
                className="absolute inset-0 h-full w-full -rotate-90"
                aria-hidden="true"
              >
                <circle cx="140" cy="140" r={RADIUS} fill="none" stroke="#334155" strokeWidth="10" />
                <circle
                  cx="140"
                  cy="140"
                  r={RADIUS}
                  fill="none"
                  stroke={ringColor}
                  strokeWidth="10"
                  strokeLinecap="round"
                  strokeDasharray={CIRCUMFERENCE}
                  strokeDashoffset={dashOffset}
                  style={{ transition: 'stroke-dashoffset 0.25s linear' }}
                />
              </svg>
              <div className="flex flex-col items-center" role="timer">
                <span className="text-7xl font-bold tabular-nums tracking-tight text-white sm:text-8xl">
                  {clock}
                </span>
                {snapshot && snapshot.subject.trim() !== '' && (
                  <span className="mt-3 max-w-64 truncate text-center text-base text-slate-300 sm:text-lg">
                    {snapshot.subject}
                  </span>
                )}
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2">
              {snapshot && (
                <button
                  type="button"
                  onClick={handlePauseResume}
                  className="min-h-11 rounded-lg border border-slate-700 bg-slate-800 px-4 text-sm font-medium text-slate-100 transition-colors hover:bg-slate-700"
                >
                  {paused ? 'Resume' : 'Pause'}
                </button>
              )}
              {snapshot && (
                <button
                  type="button"
                  onClick={() => (onBreak ? handleSkipBreak() : handleStartBreak())}
                  className="min-h-11 rounded-lg border border-slate-700 bg-slate-800 px-4 text-sm font-medium text-slate-100 transition-colors hover:bg-slate-700"
                >
                  Skip
                </button>
              )}
              <button
                type="button"
                onClick={handleExitZen}
                className="min-h-11 rounded-lg border border-slate-700 bg-slate-800 px-4 text-sm font-medium text-slate-100 transition-colors hover:bg-slate-700"
              >
                Exit zen
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
