// Focus timer logic (Pro tier) - the pure half of the Focus tab. The UI owns
// nothing but a serialized TimerSnapshot; every transition is computed here so
// it can be unit-tested without a clock. Wall-clock truth comes from ONE
// number: endAt (epoch ms). Pausing stores the remaining ms, so a paused timer
// survives a refresh exactly; a running timer survives by its endAt.

import type { CardRating } from './types.ts'

export type TimerMode = 'work' | 'break' | 'long-break' | 'idle'

export interface TimerSnapshot {
  /** 'work' | 'break' | 'long-break'. Absent when idle. */
  mode: TimerMode
  /** Epoch ms when the current block ends (only meaningful when running). */
  endAt: number
  /** Paused: remaining ms instead of endAt. null while running. */
  pausedRemainingMs: number | null
  /** The subject a completed work block logs against. */
  subject: string
  /** Confidence 1-5 logged with the completed block. */
  confidence: number
  /** Work-block length (minutes) this run was configured with. */
  workMinutes: number
  /** Break length (minutes) this run was configured with. */
  breakMinutes: number
  /** Completed work blocks in this run (drives the long break every 4th). */
  cycles: number
  /** Epoch ms when the run started (for honest "kept this tab open" stats). */
  startedAt: number
}

export const LONG_BREAK_EVERY = 4
export const LONG_BREAK_MINUTES = 15

export const TIMER_STORAGE_KEY = 'studysprint.timer'

/** ms remaining in the current block right now (0 when the block is over). */
export function remainingMs(snapshot: TimerSnapshot, now: number): number {
  if (snapshot.pausedRemainingMs !== null) return Math.max(0, snapshot.pausedRemainingMs)
  return Math.max(0, snapshot.endAt - now)
}

/** Total ms of the current block (for the progress ring). */
export function totalMs(snapshot: TimerSnapshot): number {
  const minutes =
    snapshot.mode === 'work'
      ? snapshot.workMinutes
      : snapshot.mode === 'break'
        ? snapshot.breakMinutes
        : snapshot.mode === 'long-break'
          ? LONG_BREAK_MINUTES
          : 0
  return minutes * 60_000
}

/** 0-100 progress through the current block (100 = finished). */
export function progressPercent(snapshot: TimerSnapshot, now: number): number {
  const total = totalMs(snapshot)
  if (total <= 0) return 0
  const remaining = remainingMs(snapshot, now)
  return Math.min(100, Math.round(((total - remaining) / total) * 100))
}

export function formatClock(ms: number): string {
  const totalSeconds = Math.ceil(ms / 1000)
  const m = Math.floor(totalSeconds / 60)
  const s = totalSeconds % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

/** The break mode that follows a completed work block. */
export function nextBreakMode(cycles: number): 'break' | 'long-break' {
  // Every LONG_BREAK_EVERY-th completed block earns the long break.
  return cycles > 0 && cycles % LONG_BREAK_EVERY === 0 ? 'long-break' : 'break'
}

export function breakMinutesFor(mode: TimerMode, breakMinutes: number): number {
  return mode === 'long-break' ? LONG_BREAK_MINUTES : breakMinutes
}

/**
 * Restore a snapshot found in localStorage on mount. Returns the snapshot to
 * keep (paused or still running) plus, if a WORK block finished while the tab
 * was closed, the log-worthy completion - the timer pays you even if you walk
 * away, which is the whole point of endAt-based timing.
 */
export function restoreSnapshot(
  raw: TimerSnapshot | null,
  now: number
): { snapshot: TimerSnapshot | null; completedWork: { subject: string; minutes: number; confidence: number } | null } {
  if (!raw || !raw.mode || raw.mode === 'idle') return { snapshot: null, completedWork: null }

  // Paused timers simply come back paused.
  if (raw.pausedRemainingMs !== null) {
    return { snapshot: raw, completedWork: null }
  }

  // Still running: keep as-is (endAt is absolute, nothing to recompute).
  if (raw.endAt > now) return { snapshot: raw, completedWork: null }

  // The block ended while the tab was closed.
  if (raw.mode === 'work') {
    // Log the full block (its length is the promise the timer made when it
    // started - no partial credit guessing how long the tab stayed open).
    return {
      snapshot: null,
      completedWork: {
        subject: raw.subject,
        minutes: raw.workMinutes,
        confidence: raw.confidence,
      },
    }
  }

  // A break ended silently - just drop it; no one wants a paused old break.
  return { snapshot: null, completedWork: null }
}

/** A fresh work snapshot (Start). */
export function startWork(opts: {
  subject: string
  confidence: number
  workMinutes: number
  breakMinutes: number
  cycles: number
  now: number
}): TimerSnapshot {
  return {
    mode: 'work',
    endAt: opts.now + opts.workMinutes * 60_000,
    pausedRemainingMs: null,
    subject: opts.subject,
    confidence: opts.confidence,
    workMinutes: opts.workMinutes,
    breakMinutes: opts.breakMinutes,
    cycles: opts.cycles,
    startedAt: opts.now,
  }
}

/** A fresh break snapshot (auto or manual start). */
export function startBreak(
  previous: TimerSnapshot,
  mode: 'break' | 'long-break',
  now: number
): TimerSnapshot {
  const minutes = breakMinutesFor(mode, previous.breakMinutes)
  return {
    ...previous,
    mode,
    endAt: now + minutes * 60_000,
    pausedRemainingMs: null,
    startedAt: now,
  }
}

/** Pause: freeze the remaining time. No-op when already paused. */
export function pause(snapshot: TimerSnapshot, now: number): TimerSnapshot {
  if (snapshot.pausedRemainingMs !== null) return snapshot
  return { ...snapshot, pausedRemainingMs: remainingMs(snapshot, now) }
}

/** Resume: re-anchor endAt from the frozen remaining time. */
export function resume(snapshot: TimerSnapshot, now: number): TimerSnapshot {
  if (snapshot.pausedRemainingMs === null) return snapshot
  return { ...snapshot, endAt: now + snapshot.pausedRemainingMs, pausedRemainingMs: null }
}

/** Serialize / deserialize (localStorage round-trip with defensive checks). */
export function serialize(snapshot: TimerSnapshot | null): string | null {
  if (!snapshot) return null
  return JSON.stringify(snapshot)
}

export function deserialize(raw: string | null): TimerSnapshot | null {
  if (!raw) return null
  try {
    const parsed = JSON.parse(raw) as Partial<TimerSnapshot>
    if (
      typeof parsed.mode !== 'string' ||
      typeof parsed.endAt !== 'number' ||
      typeof parsed.workMinutes !== 'number' ||
      typeof parsed.breakMinutes !== 'number'
    ) {
      return null
    }
    return {
      mode: parsed.mode,
      endAt: parsed.endAt,
      pausedRemainingMs:
        typeof parsed.pausedRemainingMs === 'number' ? parsed.pausedRemainingMs : null,
      subject: typeof parsed.subject === 'string' ? parsed.subject : '',
      confidence: typeof parsed.confidence === 'number' ? parsed.confidence : 3,
      workMinutes: parsed.workMinutes,
      breakMinutes: parsed.breakMinutes,
      cycles: typeof parsed.cycles === 'number' ? parsed.cycles : 0,
      startedAt: typeof parsed.startedAt === 'number' ? parsed.startedAt : parsed.endAt,
    }
  } catch {
    return null
  }
}

/** Confidence values map 1-5 exactly like the session form. */
export function isValidConfidence(n: unknown): n is number {
  return typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= 5
}

// CardRating import kept for the UI's typing convenience; re-exported so the
// Focus page does not need to know about types.ts.
export type { CardRating }
