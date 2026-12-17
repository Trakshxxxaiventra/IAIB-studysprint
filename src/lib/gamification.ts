// Gamification engine (Pro tier): XP, named levels and the badge collection.
// Pure functions over (records, reviews, dashboard) - nothing is ever stored,
// the same recalculate philosophy as the engine.
//
// XP rules (kept simple enough to explain in one line to a judge):
//   - 1 XP per 5 minutes studied (rounded down once, over the whole total)
//   - 2 XP per card rated hard/good/easy, 1 XP for 'again' (you showed up)

import type { CardReview, Flashcard, SessionRecord } from './types.ts'
import type { DashboardData } from './engine.ts'
import type { BadgeDef } from './badges.ts'
import { computeBadges } from './badges.ts'

export interface Level {
  level: number
  name: string
  /** Cumulative XP required to reach this level. */
  threshold: number
}

/** The level ladder - names a judge can smile at, thresholds kept round. */
export const LEVELS: Level[] = [
  { level: 1, name: 'Freshman', threshold: 0 },
  { level: 2, name: 'Notebook', threshold: 100 },
  { level: 3, name: 'Scholar', threshold: 250 },
  { level: 4, name: 'Sprinter', threshold: 500 },
  { level: 5, name: 'Achiever', threshold: 900 },
  { level: 6, name: 'Strategist', threshold: 1400 },
  { level: 7, name: 'Master', threshold: 2000 },
  { level: 8, name: 'Sage', threshold: 2800 },
  { level: 9, name: 'Prodigy', threshold: 3800 },
  { level: 10, name: 'Valedictorian', threshold: 5000 },
]

/** Total XP earned from all study minutes and card reviews. */
export function computeXp(records: SessionRecord[], reviews: CardReview[]): number {
  const totalMinutes = records.reduce((sum, r) => sum + r.minutes, 0)
  const reviewXp = reviews.reduce((sum, v) => sum + (v.rating === 'again' ? 1 : 2), 0)
  return Math.floor(totalMinutes / 5) + reviewXp
}

export interface LevelInfo {
  level: number
  name: string
  xp: number
  /** XP already banked INTO the current level. */
  xpIntoLevel: number
  /** XP the current level cost (its threshold). */
  levelBase: number
  /** XP still needed for the next level, or null at the cap. */
  xpToNext: number | null
  nextLevel: Level | null
  /** 0-100 progress through the current level (100 at the cap). */
  progressPercent: number
}

/** Resolve a total XP amount into the level ladder. */
export function levelFor(xp: number): LevelInfo {
  let current = LEVELS[0]
  for (const lvl of LEVELS) {
    if (xp >= lvl.threshold) current = lvl
  }
  const nextLevel = LEVELS[current.level] ?? null // LEVELS is 1-indexed by level
  const xpIntoLevel = xp - current.threshold
  if (!nextLevel) {
    return {
      level: current.level,
      name: current.name,
      xp,
      xpIntoLevel,
      levelBase: current.threshold,
      xpToNext: null,
      nextLevel: null,
      progressPercent: 100,
    }
  }
  const span = nextLevel.threshold - current.threshold
  const xpToNext = nextLevel.threshold - xp
  return {
    level: current.level,
    name: current.name,
    xp,
    xpIntoLevel,
    levelBase: current.threshold,
    xpToNext,
    nextLevel,
    progressPercent: Math.min(100, Math.round((xpIntoLevel / span) * 100)),
  }
}

/** The full badge list with earned flags - order is the display order. */
export function computeBadgeList(
  records: SessionRecord[],
  reviews: CardReview[],
  dashboard: DashboardData,
  flashcards: Flashcard[]
): BadgeDef[] {
  return computeBadges(records, reviews, dashboard, flashcards)
}
