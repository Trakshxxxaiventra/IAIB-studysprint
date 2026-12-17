// The badge catalog (Pro tier). Pure data + predicates; gamification.ts
// exposes it through computeBadgeList. Keep every predicate cheap: the whole
// list recomputes on every mutation, like everything else in the app.

import type { CardReview, Flashcard, SessionRecord } from './types.ts'
import type { DashboardData } from './engine.ts'

export interface BadgeDef {
  id: string
  name: string
  description: string
  earned: boolean
}

/** Local hour of an ISO timestamp (when the student actually sat down). */
function hourOf(iso: string): number {
  const d = new Date(iso)
  return Number.isFinite(d.getTime()) ? d.getHours() : -1
}

/** Local weekday of a 'YYYY-MM-DD' date string (0 = Sunday). */
function weekdayOf(dateStr: string): number {
  const [y, m, d] = dateStr.split('-').map(Number)
  return new Date(y, m - 1, d).getDay()
}

export function computeBadges(
  records: SessionRecord[],
  reviews: CardReview[],
  dashboard: DashboardData,
  flashcards: Flashcard[]
): BadgeDef[] {
  const totalMinutes = records.reduce((sum, r) => sum + r.minutes, 0)
  const hasEarlyBird = records.some((r) => hourOf(r.createdAt) >= 5 && hourOf(r.createdAt) < 8)
  const hasNightOwl = records.some((r) => hourOf(r.createdAt) >= 22 || hourOf(r.createdAt) < 5)
  const hasMarathon = records.some((r) => r.minutes >= 120)
  const weekendDays = new Set(
    records
      .filter((r) => weekdayOf(r.date) === 0 || weekdayOf(r.date) === 6)
      .map((r) => r.date)
  )
  const hasMasteredCard = flashcards.some((c) => c.intervalDays >= 21)

  const def = (id: string, name: string, description: string, earned: boolean): BadgeDef => ({
    id,
    name,
    description,
    earned,
  })

  return [
    def('first-session', 'First Steps', 'Log your first study session', records.length >= 1),
    def('ten-sessions', 'Warming Up', 'Log 10 sessions', records.length >= 10),
    def('fifty-sessions', 'Half Century', 'Log 50 sessions', records.length >= 50),
    def('streak-3', 'On a Roll', '3-day study streak', dashboard.streakDays >= 3),
    def('streak-7', 'Unstoppable', '7-day study streak', dashboard.streakDays >= 7),
    def('streak-14', 'Iron Will', '14-day study streak', dashboard.streakDays >= 14),
    def('hours-10', 'Ten Hours Deep', '10 lifetime hours studied', totalMinutes >= 600),
    def('hours-50', 'Fifty Hours Deep', '50 lifetime hours studied', totalMinutes >= 3000),
    def('marathon', 'Marathoner', 'A single session of 2 hours or more', hasMarathon),
    def('early-bird', 'Early Bird', 'Log a session before 8am', hasEarlyBird),
    def('night-owl', 'Night Owl', 'Log a session after 10pm', hasNightOwl),
    def('weekend-warrior', 'Weekend Warrior', 'Study on 3 different weekend days', weekendDays.size >= 3),
    def('goal-crusher', 'Goal Crusher', 'Hit your weekly target', dashboard.goalReached),
    def('card-shark', 'Card Shark', 'Review your first flashcard', reviews.length >= 1),
    def('deck-builder', 'Deck Builder', 'Create 10 flashcards', flashcards.length >= 10),
    def('review-master', 'Review Master', '100 card reviews', reviews.length >= 100),
    def('mastered-card', 'It Sticks', 'Push one card to a 3-week interval', hasMasteredCard),
  ]
}
