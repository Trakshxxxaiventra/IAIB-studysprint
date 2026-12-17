// StudySprint shared types (blueprint Section 5.1 / 5.2, extended by the Pro
// tier: flashcards, review log, focus-timer and theme settings).
//
// Schema v2 (Pro tier) added flashcards, the review log and optional settings.
// Schema v3 (Wave 2) adds, again strictly additive:
//   - subjects: per-subject customizations (chart color, weekly goal minutes)
//   - topics:   the syllabus/chapter tracker (one checklist per subject)

/** One logged study session. The four spec fields stay verbatim. */
export interface SessionRecord {
  /** Generated once at creation (crypto.randomUUID()), never reused. */
  id: string
  /** Local calendar date, 'YYYY-MM-DD'. Never a future date (validation). */
  date: string
  /** Subject name, trimmed, non-empty. Grouped case-insensitively. */
  subject: string
  /** Positive whole number of minutes, at least 1. */
  minutes: number
  /** Confidence rating, an integer from 1 to 5. */
  confidence: number
  /** ISO timestamp set at insertion, never edited. */
  createdAt: string
  /** ISO timestamp refreshed on edit. */
  updatedAt: string
  /**
   * How the session was logged: 'timer' when a finished Focus block logged
   * itself, 'manual' (or absent, for older records) when typed into the form.
   * Feeds the daily quests; strictly additive so old snapshots stay valid.
   */
  source?: 'manual' | 'timer'
}

/** The four review buttons of the SM-2 flow, ordered worst to best. */
export type CardRating = 'again' | 'hard' | 'good' | 'easy'

/**
 * One spaced-repetition flashcard. The scheduling fields (ease, intervalDays,
 * reps, lapses, dueDate) are the classic SM-2 state; `subject` ties the card
 * into the same subject analytics the sessions use.
 */
export interface Flashcard {
  id: string
  /** Deck = subject. Grouped case-insensitively, like sessions. */
  subject: string
  /** Question side. Non-empty, at most 500 characters. */
  front: string
  /** Answer side. Non-empty, at most 500 characters. */
  back: string
  /** SM-2 ease factor, clamped to [1.3, 3.0]. New cards start at 2.5. */
  ease: number
  /** Current interval in days. 0 until the first non-again rating. */
  intervalDays: number
  /** Local date 'YYYY-MM-DD' when this card is due next. */
  dueDate: string
  /** SM-2 repetition count (consecutive non-again reviews). */
  reps: number
  /** How many times the answer was forgotten (rating 'again'). */
  lapses: number
  /** ISO timestamp of the most recent review, null for new cards. */
  lastReviewedAt: string | null
  createdAt: string
  updatedAt: string
}

/** One entry in the review log - written exactly once per button press. */
export interface CardReview {
  id: string
  cardId: string
  /** Copy of the card's subject at review time (survives card deletion). */
  subject: string
  rating: CardRating
  /** Local calendar date of the review, 'YYYY-MM-DD'. */
  date: string
  createdAt: string
}

export type Theme = 'light' | 'dark'

/**
 * A user-customized subject (schema v3). Subjects themselves are still derived
 * from records/cards/topics - a profile only adds presentation and a goal.
 */
export interface SubjectProfile {
  /** Lowercased trimmed subject name - the stable grouping key. */
  key: string
  /** Display name (the most recent casing typed into a form). */
  name: string
  /** Hex color like '#4f46e5'. Used by charts and deck chips. */
  color: string
  /** Optional per-subject weekly goal in minutes (15..10080). null = none. */
  weeklyGoalMinutes: number | null
}

/** One syllabus chapter/topic in the per-subject tracker (schema v3). */
export interface SyllabusTopic {
  id: string
  /** Subject name; grouped case-insensitively like everything else. */
  subject: string
  /** Chapter/topic title. Non-empty, at most 200 characters. */
  title: string
  done: boolean
  /** ISO timestamp set once when marked done, null otherwise. */
  completedAt: string | null
  /** ISO timestamp set at creation, never edited. */
  createdAt: string
}

/** User settings, persisted exactly like records. */
export interface Settings {
  /** Weekly study-hours goal. Positive number between 1 and 168. */
  weeklyGoalHours: number
  /** Optional exam date ('YYYY-MM-DD') or null. Feeds the countdown + coach. */
  examDate: string | null
  /**
   * Pomodoro work-block length in minutes, 1-120. Absent in v1 snapshots;
   * helpers in validation.ts read it with a default of 25.
   */
  focusMinutes?: number
  /** Break length in minutes, 1-60. Absent in v1 snapshots; default 5. */
  breakMinutes?: number
  /** UI theme. Absent in v1 snapshots; default 'light'. */
  theme?: Theme
  /**
   * Wave 3: whether the daily study reminder is on. Absent in older snapshots;
   * the accessor in validation.ts reads it with a default of false.
   */
  reminderEnabled?: boolean
  /**
   * Wave 3: the daily reminder time, 'HH:MM' (24h). Absent in older snapshots;
   * the accessor reads it with a default of 19:00.
   */
  reminderTime?: string
}

/**
 * Everything stored in the browser under the single localStorage key.
 * schemaVersion 1 = the original competition build (sessions only).
 * schemaVersion 2 = Pro tier (adds flashcards + reviews).
 * schemaVersion 3 = Wave 2 (adds subject profiles + syllabus topics).
 * The storage layer migrates older snapshots forward on load; it never
 * writes an older schema back.
 */
export interface StudyData {
  schemaVersion: 1 | 2 | 3
  settings: Settings
  records: SessionRecord[]
  /** Pro tier. Absent in v1 snapshots; the storage layer always emits []. */
  flashcards: Flashcard[]
  /** Pro tier review log. Absent in v1 snapshots; emitted as []. */
  reviews: CardReview[]
  /** Wave 2 subject customizations. Absent in v1/v2; emitted as []. */
  subjects: SubjectProfile[]
  /** Wave 2 syllabus tracker. Absent in v1/v2; emitted as []. */
  topics: SyllabusTopic[]
}

/** Raw values as they arrive from the add/edit form, before validation. */
export interface SessionFormValues {
  date: string
  subject: string
  minutes: string
  confidence: string
}

/** Inline field errors for the session form. At most one message per field. */
export interface SessionFormErrors {
  date?: string
  subject?: string
  minutes?: string
  confidence?: string
}

/** Raw values from the flashcard add/edit form, before validation. */
export interface CardFormValues {
  subject: string
  front: string
  back: string
}

/** Inline field errors for the flashcard form. At most one message per field. */
export interface CardFormErrors {
  subject?: string
  front?: string
  back?: string
}
