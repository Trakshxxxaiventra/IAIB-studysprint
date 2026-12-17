'use client'

// ReminderService (Wave 3): the background half of the daily study reminder.
// Mounted exactly once in the root layout INSIDE StudyProvider (layout.tsx) -
// it renders nothing at all. While any tab of the app is open it checks every
// 30 s whether the chosen hour has been reached today and, if so, fires ONE
// desktop notification whose body is built from the live dashboard numbers
// (the same fields the coach reads). The once-per-day dedupe marker lives in
// localStorage under studysprint.reminder.
//
// Everything here runs inside effects - no Date is ever touched during
// render, so cacheComponents/SSR stay safe.

import { useEffect, useRef } from 'react'
import { useStudy } from './StudyProvider'
import { getReminderEnabled, getReminderTime } from '@/lib/validation'
import { toLocalDateStr } from '@/lib/week'
import {
  buildReminderMessage,
  loadReminderState,
  reminderDue,
  remindersSupported,
  saveReminderDate,
  type ReminderSummary,
} from '@/lib/reminders'

const CHECK_INTERVAL_MS = 30_000

export function ReminderService() {
  const { hydrated, data, dashboard } = useStudy()

  // The freshest snapshot for each tick. The interval is set up once after
  // hydration, so the tick must read through a ref instead of a closure -
  // the same idiom StudyProvider uses for the late Undo mutations.
  const latest = useRef({ data, dashboard })
  useEffect(() => {
    latest.current = { data, dashboard }
  })

  useEffect(() => {
    // NO-OP until the real snapshot has hydrated (and never on the server).
    if (!hydrated) return

    // One tick: guards first, then the at-most-once-per-day fire. Wrapped
    // defensively end to end - one bad tick must never crash the app; the
    // next one simply tries again.
    function tick() {
      try {
        const { data: current, dashboard: currentDashboard } = latest.current
        if (!getReminderEnabled(current.settings)) return
        if (!remindersSupported()) return
        if (Notification.permission !== 'granted') return
        const now = new Date()
        const state = loadReminderState()
        if (!reminderDue(true, getReminderTime(current.settings), state.lastDate, now)) return

        // The summary mirrors CoachPanel's CoachSummary derivation - only
        // the fields the message builder needs (no dueCards, no level).
        const summary: ReminderSummary = {
          remainingMinutes: currentDashboard.remainingMinutes,
          goalReached: currentDashboard.goalReached,
          goalHours: currentDashboard.goalHours,
          weakestSubject: currentDashboard.weakestSubject,
          neglectList: currentDashboard.neglectList,
          streakDays: currentDashboard.streakDays,
        }
        const message = buildReminderMessage(summary)
        try {
          // The tag lets multiple open tabs' reminders visually collapse.
          new Notification('StudySprint', { body: message, tag: 'studysprint-daily' })
        } catch {
          // Some browsers throw on construction (permission quirks) - a
          // failed notification must NOT mark the day as done.
          return
        }
        saveReminderDate(toLocalDateStr(now))
      } catch {
        // Best-effort by design: the next tick retries.
      }
    }

    // One immediate check (a tab opened after the chosen hour fires right
    // away) plus the 30 s heartbeat while the tab stays open.
    tick()
    const interval = setInterval(tick, CHECK_INTERVAL_MS)
    return () => clearInterval(interval)
  }, [hydrated])

  return null
}
