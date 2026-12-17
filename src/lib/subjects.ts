// Subject colors and syllabus grouping (Wave 2, schema v3).
//
// Subjects are DERIVED from the data (records, cards, topics) - they were never
// a first-class list. A SubjectProfile only attaches presentation (a color) and
// an optional per-subject weekly goal to a derived name. The color resolver
// below is the single source of truth every chart and deck chip should use:
// a stored profile wins; uncustomized subjects fall back to a STABLE palette
// color derived from a hash of the lowercased name (stable across pages and
// reloads, no "subject order" needed).

import type { SubjectProfile, SyllabusTopic } from './types.ts'

/** Preset swatches offered in the Settings subject manager. */
export const SUBJECT_PALETTE: readonly string[] = [
  '#4f46e5', // indigo
  '#7c3aed', // violet
  '#0284c7', // sky
  '#059669', // emerald
  '#d97706', // amber
  '#e11d48', // rose
  '#0d9488', // teal
  '#c026d3', // fuchsia
  '#65a30d', // lime
  '#475569', // slate
]

/** The stable grouping key for a subject name (lowercased, trimmed). */
export function subjectKey(name: string): string {
  return name.trim().toLowerCase()
}

/** Deterministic fallback color for a subject with no profile yet. */
export function fallbackColorFor(name: string): string {
  const key = subjectKey(name)
  let hash = 0
  for (let i = 0; i < key.length; i++) {
    hash = (hash * 31 + key.charCodeAt(i)) >>> 0
  }
  return SUBJECT_PALETTE[hash % SUBJECT_PALETTE.length]
}

/**
 * The ONE color resolver for charts, deck chips and calendar accents.
 * A stored profile wins; otherwise the stable hash fallback.
 */
export function colorForSubject(name: string, profiles: SubjectProfile[]): string {
  const key = subjectKey(name)
  const profile = profiles.find((p) => p.key === key)
  return profile ? profile.color : fallbackColorFor(name)
}

/** The per-subject weekly goal in minutes, or null when none is set. */
export function subjectGoalMinutes(name: string, profiles: SubjectProfile[]): number | null {
  const key = subjectKey(name)
  const profile = profiles.find((p) => p.key === key)
  return profile?.weeklyGoalMinutes ?? null
}

// ---- syllabus grouping ----

/** One subject group of the syllabus tracker, with progress computed. */
export interface SyllabusGroup {
  /** Display name (the most recent casing used when the topic was added). */
  subject: string
  /** Grouping key (lowercased). */
  key: string
  topics: SyllabusTopic[]
  done: number
  total: number
  /** 0..100, rounded to a whole percent. */
  percent: number
  /** Progress-bar color from the subject profiles (or the fallback). */
  color: string
  /** This subject's weekly goal in minutes, or null. */
  goalMinutes: number | null
}

/**
 * Group topics by subject (case-insensitive), compute per-group progress and
 * overall totals. Groups are sorted by display name so the page never jitters.
 */
export function groupSyllabus(
  topics: SyllabusTopic[],
  profiles: SubjectProfile[]
): { groups: SyllabusGroup[]; done: number; total: number; percent: number } {
  const byKey = new Map<string, { name: string; topics: SyllabusTopic[] }>()
  for (const topic of topics) {
    const key = subjectKey(topic.subject)
    const group = byKey.get(key)
    if (group) {
      group.topics.push(topic)
      group.name = topic.subject.trim() // latest casing wins
    } else {
      byKey.set(key, { name: topic.subject.trim(), topics: [topic] })
    }
  }

  const groups: SyllabusGroup[] = [...byKey.values()]
    .map((group) => {
      const done = group.topics.filter((t) => t.done).length
      const total = group.topics.length
      return {
        subject: group.name,
        key: subjectKey(group.name),
        topics: group.topics,
        done,
        total,
        percent: total === 0 ? 0 : Math.round((done / total) * 100),
        color: colorForSubject(group.name, profiles),
        goalMinutes: subjectGoalMinutes(group.name, profiles),
      }
    })
    .sort((a, b) => a.subject.localeCompare(b.subject))

  const done = groups.reduce((sum, g) => sum + g.done, 0)
  const total = groups.reduce((sum, g) => sum + g.total, 0)
  return {
    groups,
    done,
    total,
    percent: total === 0 ? 0 : Math.round((done / total) * 100),
  }
}
