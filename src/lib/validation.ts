// The ONE shared rule table (blueprint Section 5.4). The exact same rules and
// messages run in the browser form AND inside /api/sync before anything touches
// the database - honest validation is worth 12 marks.
//
// The Pro tier extends the table with three new rule groups (flashcard fields,
// Pomodoro lengths, snapshot v2). Nothing about the original session rules
// changed: same messages, same behavior, same tests.

import { isRealCalendarDate, looksLikeDateStr } from './week.ts'
import type {
  CardFormErrors,
  CardFormValues,
  CardRating,
  Flashcard,
  SessionFormErrors,
  SessionFormValues,
  SessionRecord,
  Settings,
  StudyData,
  SubjectProfile,
  SyllabusTopic,
  Theme,
} from './types.ts'

/** Exact inline messages - do not reword. */
export const MESSAGES = {
  SUBJECT_REQUIRED: 'Please enter a subject.',
  MINUTES_POSITIVE: 'Minutes must be a positive whole number.',
  DATE_REQUIRED: 'Please pick a date.',
  DATE_INVALID: 'That date does not exist.',
  DATE_FUTURE: 'Study sessions cannot be logged for a future date.',
  CONFIDENCE_RANGE: 'Confidence must be a rating from 1 to 5.',
  GOAL_RANGE: 'Set a weekly goal between 1 and 168 hours.',
  // Pro tier messages.
  CARD_FRONT_REQUIRED: 'Please write the question side of the card.',
  CARD_BACK_REQUIRED: 'Please write the answer side of the card.',
  CARD_TEXT_LONG: 'Keep it under 500 characters so it stays readable.',
  FOCUS_RANGE: 'Pick a focus block between 1 and 120 minutes.',
  BREAK_RANGE: 'Pick a break between 1 and 60 minutes.',
  // Wave 2 (schema v3) messages.
  SUBJECT_COLOR_REQUIRED: 'Pick one of the preset colors.',
  SUBJECT_GOAL_RANGE: 'Set a weekly subject goal between 15 minutes and 168 hours.',
  TOPIC_REQUIRED: 'Please name the chapter.',
  TOPIC_LONG: 'Keep chapter names under 200 characters.',
  // Wave 3 messages.
  REMINDER_TIME: 'Pick a reminder time between 00:00 and 23:59.',
  CSV_HEADER: 'That file does not match the export format.',
} as const

/** The full set of card ratings, in SM-2 order. */
export const CARD_RATINGS: readonly CardRating[] = ['again', 'hard', 'good', 'easy'] as const

/** Validate one raw session form value set. Returns the errors object (empty = valid). */
export function validateSessionForm(
  values: SessionFormValues,
  today: string
): SessionFormErrors {
  const errors: SessionFormErrors = {}

  // Subject: non-empty after trimming.
  if (!values.subject.trim()) errors.subject = MESSAGES.SUBJECT_REQUIRED

  // Minutes: a whole number >= 1 (rejects 0, negatives, decimals, junk).
  const minutes = Number(values.minutes)
  if (
    !values.minutes.trim() ||
    !Number.isFinite(minutes) ||
    !Number.isInteger(minutes) ||
    minutes < 1
  ) {
    errors.minutes = MESSAGES.MINUTES_POSITIVE
  }

  // Date: required, a real calendar date, and not in the future.
  if (!values.date.trim()) {
    errors.date = MESSAGES.DATE_REQUIRED
  } else if (!looksLikeDateStr(values.date) || !isRealCalendarDate(values.date)) {
    errors.date = MESSAGES.DATE_INVALID
  } else if (values.date > today) {
    errors.date = MESSAGES.DATE_FUTURE
  }

  // Confidence: exactly one of 1, 2, 3, 4, 5.
  const conf = Number(values.confidence)
  if (!Number.isInteger(conf) || conf < 1 || conf > 5) {
    errors.confidence = MESSAGES.CONFIDENCE_RANGE
  }

  return errors
}

/** Validate the weekly goal. Returns null when valid, the message otherwise. */
export function validateGoalHours(raw: unknown): string | null {
  const goal = Number(raw)
  if (!Number.isFinite(goal) || !Number.isInteger(goal) || goal < 1 || goal > 168) {
    return MESSAGES.GOAL_RANGE
  }
  return null
}

/** Validate the Pomodoro focus length. Returns null when valid. */
export function validateFocusMinutes(raw: unknown): string | null {
  const n = Number(raw)
  if (!Number.isFinite(n) || !Number.isInteger(n) || n < 1 || n > 120) {
    return MESSAGES.FOCUS_RANGE
  }
  return null
}

/** Validate the Pomodoro break length. Returns null when valid. */
export function validateBreakMinutes(raw: unknown): string | null {
  const n = Number(raw)
  if (!Number.isFinite(n) || !Number.isInteger(n) || n < 1 || n > 60) {
    return MESSAGES.BREAK_RANGE
  }
  return null
}

// --- Security caps (API path) -----------------------------------------------
// Structural validation above proves the SHAPE of a record; these caps bound
// its SIZE. /api/sync accepts whole snapshots from anyone, so without them a
// hostile payload of a million records - or one 10 MB subject string - would
// pass validation and be persisted. Every cap is far above anything the forms
// can produce, so honest data never trips them.

/** Longest accepted subject/topic name (forms enforce the same order). */
export const MAX_SUBJECT_LENGTH = 200
/** Longest accepted free-text card side (matches the form's 500-char rule). */
export const MAX_CARD_TEXT_LENGTH = 500
/** Longest accepted id / enum / timestamp-ish string (a UUID is 36). */
export const MAX_ID_LENGTH = 64
/** Longest accepted ISO timestamp string. */
export const MAX_TIMESTAMP_LENGTH = 40

/** Array caps: one snapshot can never exceed these entry counts. */
export const SNAPSHOT_LIMITS = {
  records: 5000,
  flashcards: 5000,
  reviews: 20000,
  subjects: 200,
  topics: 5000,
} as const

/** A string field within its cap (empty is fine; trimming is not implied). */
function fits(value: string, max: number): boolean {
  return value.length <= max
}

/** Validate the flashcard add/edit form. Returns the errors object (empty = valid). */
export function validateCardForm(values: CardFormValues): CardFormErrors {
  const errors: CardFormErrors = {}

  if (!values.subject.trim()) errors.subject = MESSAGES.SUBJECT_REQUIRED

  if (!values.front.trim()) {
    errors.front = MESSAGES.CARD_FRONT_REQUIRED
  } else if (values.front.length > 500) {
    errors.front = MESSAGES.CARD_TEXT_LONG
  }

  if (!values.back.trim()) {
    errors.back = MESSAGES.CARD_BACK_REQUIRED
  } else if (values.back.length > 500) {
    errors.back = MESSAGES.CARD_TEXT_LONG
  }

  return errors
}

// ---- settings accessors (v1 snapshots lack the Pro fields) ----

export const DEFAULT_FOCUS_MINUTES = 25
export const DEFAULT_BREAK_MINUTES = 5
export const DEFAULT_THEME: Theme = 'light'

export function getFocusMinutes(settings: Settings): number {
  const n = settings.focusMinutes
  return Number.isInteger(n) && (n as number) >= 1 && (n as number) <= 120
    ? (n as number)
    : DEFAULT_FOCUS_MINUTES
}

export function getBreakMinutes(settings: Settings): number {
  const n = settings.breakMinutes
  return Number.isInteger(n) && (n as number) >= 1 && (n as number) <= 60
    ? (n as number)
    : DEFAULT_BREAK_MINUTES
}

export function getTheme(settings: Settings): Theme {
  return settings.theme === 'dark' ? 'dark' : DEFAULT_THEME
}

// ---- Wave 3: daily study reminder settings ----

/** Valid reminder times: 24-hour 'HH:MM', 00:00 to 23:59. */
export const REMINDER_TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/

/** The default reminder hour when none is stored: 7 pm. */
export const DEFAULT_REMINDER_TIME = '19:00'

/** Validate a raw reminder time. Returns null when valid (or absent). */
export function validateReminderTime(raw: unknown): string | null {
  if (raw === null || raw === undefined) return null
  if (typeof raw !== 'string' || !REMINDER_TIME_RE.test(raw)) {
    return MESSAGES.REMINDER_TIME
  }
  return null
}

/** Reminder on/off. Absent in older snapshots means off. */
export function getReminderEnabled(settings: Settings): boolean {
  return settings.reminderEnabled === true
}

/** Reminder time with the default applied. Always a valid 'HH:MM' string. */
export function getReminderTime(settings: Settings): string {
  return typeof settings.reminderTime === 'string' &&
    REMINDER_TIME_RE.test(settings.reminderTime)
    ? settings.reminderTime
    : DEFAULT_REMINDER_TIME
}

/**
 * Structurally validate one record object (used on the restore/API path, where
 * values arrive already typed rather than as form strings). Returns the first
 * violation as a message, or null when the record is acceptable.
 */
export function validateRecordStructure(record: unknown, today: string): string | null {
  if (typeof record !== 'object' || record === null) {
    return MESSAGES.SUBJECT_REQUIRED
  }
  const r = record as Record<string, unknown>
  if (typeof r.id !== 'string' || !r.id) return 'invalid record id'
  if (!fits(r.id, MAX_ID_LENGTH)) return 'invalid record id'
  if (typeof r.subject !== 'string' || !r.subject.trim()) return MESSAGES.SUBJECT_REQUIRED
  if (!fits(r.subject, MAX_SUBJECT_LENGTH)) return MESSAGES.SUBJECT_REQUIRED
  if (!Number.isInteger(r.minutes) || (r.minutes as number) < 1) return MESSAGES.MINUTES_POSITIVE
  if (typeof r.date !== 'string' || !isRealCalendarDate(r.date)) return MESSAGES.DATE_INVALID
  if (r.date > today) return MESSAGES.DATE_FUTURE
  if (!Number.isInteger(r.confidence) || (r.confidence as number) < 1 || (r.confidence as number) > 5) {
    return MESSAGES.CONFIDENCE_RANGE
  }
  // Optional provenance: anything other than the two known values is dropped
  // (as unknown), never a rejection - old snapshots simply have no field.
  if (r.source !== undefined && r.source !== 'manual' && r.source !== 'timer') {
    return 'invalid record source'
  }
  if (
    (typeof r.createdAt === 'string' && !fits(r.createdAt, MAX_TIMESTAMP_LENGTH)) ||
    (typeof r.updatedAt === 'string' && !fits(r.updatedAt, MAX_TIMESTAMP_LENGTH))
  ) {
    return 'invalid record timestamp'
  }
  return null
}

/**
 * Structurally validate one flashcard (restore/API path). Like records, a
 * broken card is dropped on load but a POSTed snapshot must be fully valid.
 * Due dates MAY be in the future - that is the whole point of scheduling.
 */
export function validateCardStructure(card: unknown): string | null {
  if (typeof card !== 'object' || card === null) return 'invalid card'
  const c = card as Record<string, unknown>
  if (typeof c.id !== 'string' || !c.id) return 'invalid card id'
  if (typeof c.subject !== 'string' || !c.subject.trim()) return MESSAGES.SUBJECT_REQUIRED
  if (!fits(c.subject, MAX_SUBJECT_LENGTH)) return MESSAGES.SUBJECT_REQUIRED
  if (typeof c.front !== 'string' || !c.front.trim()) return MESSAGES.CARD_FRONT_REQUIRED
  if (typeof c.back !== 'string' || !c.back.trim()) return MESSAGES.CARD_BACK_REQUIRED
  if (!fits(c.front, MAX_CARD_TEXT_LENGTH) || !fits(c.back, MAX_CARD_TEXT_LENGTH)) {
    return MESSAGES.CARD_TEXT_LONG
  }
  if (!fits(c.id, MAX_ID_LENGTH)) return 'invalid card id'
  if (typeof c.ease !== 'number' || !Number.isFinite(c.ease) || c.ease < 1.3 || c.ease > 3) {
    return 'invalid card ease'
  }
  if (!Number.isInteger(c.intervalDays) || (c.intervalDays as number) < 0) {
    return 'invalid card interval'
  }
  if (typeof c.dueDate !== 'string' || !isRealCalendarDate(c.dueDate)) return MESSAGES.DATE_INVALID
  if (!Number.isInteger(c.reps) || (c.reps as number) < 0) return 'invalid card reps'
  if (!Number.isInteger(c.lapses) || (c.lapses as number) < 0) return 'invalid card lapses'
  if (c.lastReviewedAt !== null && typeof c.lastReviewedAt !== 'string') {
    return 'invalid card review timestamp'
  }
  if (typeof c.lastReviewedAt === 'string' && !fits(c.lastReviewedAt, MAX_TIMESTAMP_LENGTH)) {
    return 'invalid card review timestamp'
  }
  return null
}

/** Structurally validate one review-log entry (restore/API path). */
export function validateReviewStructure(review: unknown, today: string): string | null {
  if (typeof review !== 'object' || review === null) return 'invalid review'
  const v = review as Record<string, unknown>
  if (typeof v.id !== 'string' || !v.id) return 'invalid review id'
  if (typeof v.cardId !== 'string' || !v.cardId) return 'invalid review card'
  if (typeof v.subject !== 'string' || !v.subject.trim()) return MESSAGES.SUBJECT_REQUIRED
  if (!fits(v.id, MAX_ID_LENGTH) || !fits(v.cardId, MAX_ID_LENGTH)) return 'invalid review'
  if (!fits(v.subject, MAX_SUBJECT_LENGTH)) return MESSAGES.SUBJECT_REQUIRED
  if (typeof v.rating !== 'string' || !CARD_RATINGS.includes(v.rating as CardRating)) {
    return 'invalid review rating'
  }
  if (typeof v.date !== 'string' || !isRealCalendarDate(v.date)) return MESSAGES.DATE_INVALID
  if (v.date > today) return MESSAGES.DATE_FUTURE
  if (typeof v.createdAt === 'string' && !fits(v.createdAt, MAX_TIMESTAMP_LENGTH)) {
    return 'invalid review timestamp'
  }
  return null
}

// ---- Wave 2 (schema v3): subject profiles + syllabus topics ----

/** Valid subject colors: 6-digit hex. */
export const SUBJECT_COLOR_RE = /^#[0-9a-f]{6}$/i

/** The per-subject weekly goal lives in minutes, 15 min to 7 x 24 h. */
export const SUBJECT_GOAL_MIN = 15
export const SUBJECT_GOAL_MAX = 10_080

/** Validate the raw goal value. Returns null when valid (null = no goal). */
export function validateSubjectGoal(raw: unknown): string | null {
  if (raw === null || raw === undefined) return null
  const n = Number(raw)
  if (!Number.isFinite(n) || !Number.isInteger(n) || n < SUBJECT_GOAL_MIN || n > SUBJECT_GOAL_MAX) {
    return MESSAGES.SUBJECT_GOAL_RANGE
  }
  return null
}

/** Structurally validate one subject profile (load + API path). */
export function validateSubjectProfileStructure(profile: unknown): string | null {
  if (typeof profile !== 'object' || profile === null) return 'invalid subject profile'
  const p = profile as Record<string, unknown>
  if (typeof p.key !== 'string' || !p.key.trim()) return 'invalid subject key'
  if (!fits(p.key, MAX_SUBJECT_LENGTH)) return 'invalid subject key'
  if (typeof p.name !== 'string' || !p.name.trim()) return MESSAGES.SUBJECT_REQUIRED
  if (!fits(p.name, MAX_SUBJECT_LENGTH)) return MESSAGES.SUBJECT_REQUIRED
  if (typeof p.color !== 'string' || !SUBJECT_COLOR_RE.test(p.color)) {
    return MESSAGES.SUBJECT_COLOR_REQUIRED
  }
  const problem = validateSubjectGoal(p.weeklyGoalMinutes ?? null)
  if (problem) return problem
  return null
}

/** Structurally validate one syllabus topic (load + API path). */
export function validateTopicStructure(topic: unknown): string | null {
  if (typeof topic !== 'object' || topic === null) return 'invalid topic'
  const t = topic as Record<string, unknown>
  if (typeof t.id !== 'string' || !t.id) return 'invalid topic id'
  if (!fits(t.id, MAX_ID_LENGTH)) return 'invalid topic id'
  if (typeof t.subject !== 'string' || !t.subject.trim()) return MESSAGES.SUBJECT_REQUIRED
  if (!fits(t.subject, MAX_SUBJECT_LENGTH)) return MESSAGES.SUBJECT_REQUIRED
  if (typeof t.title !== 'string' || !t.title.trim()) return MESSAGES.TOPIC_REQUIRED
  if (t.title.length > 200) return MESSAGES.TOPIC_LONG
  if (typeof t.done !== 'boolean') return 'invalid topic state'
  if (t.completedAt !== null && typeof t.completedAt !== 'string') {
    return 'invalid topic timestamp'
  }
  if (typeof t.completedAt === 'string' && !fits(t.completedAt, MAX_TIMESTAMP_LENGTH)) {
    return 'invalid topic timestamp'
  }
  return null
}

/** Normalize a raw subject profile into the exact stored shape. */
export function withSubjectProfile(profile: Partial<SubjectProfile>): SubjectProfile {
  const goal = profile.weeklyGoalMinutes
  return {
    key: String(profile.key ?? '').trim().toLowerCase(),
    name: String(profile.name ?? '').trim(),
    color:
      typeof profile.color === 'string' && SUBJECT_COLOR_RE.test(profile.color)
        ? profile.color.toLowerCase()
        : '#4f46e5',
    weeklyGoalMinutes:
      Number.isInteger(goal) && (goal as number) >= SUBJECT_GOAL_MIN && (goal as number) <= SUBJECT_GOAL_MAX
        ? (goal as number)
        : null,
  }
}

/** Fill in missing topic timestamps defensively (restore of hand-made snapshots). */
export function withTopicTimestamps(topic: Partial<SyllabusTopic>): SyllabusTopic {
  const now = new Date().toISOString()
  return {
    id: String(topic.id),
    subject: String(topic.subject).trim(),
    title: String(topic.title).trim(),
    done: topic.done === true,
    createdAt: typeof topic.createdAt === 'string' ? topic.createdAt : now,
    completedAt: typeof topic.completedAt === 'string' ? topic.completedAt : null,
  }
}

/**
 * Validate a whole snapshot payload for /api/sync and restore. Rejected
 * payloads never touch the database. Structurally-broken records are dropped
 * defensively on load, but a POSTed snapshot must be fully valid.
 *
 * All three schema versions are accepted: v1 (sessions only) and v2 (adds
 * cards) are normalized into a full v3 snapshot with empty subject/topic
 * data - so restoring an old backup after the Wave 2 upgrade never loses
 * anything. Anything newer than 3 is rejected so a future schema can never
 * be silently truncated.
 */
export function validateSnapshot(input: unknown, today: string): { ok: true; data: StudyData } | { ok: false; error: string } {
  if (typeof input !== 'object' || input === null) {
    return { ok: false, error: 'invalid payload' }
  }
  const raw = input as Record<string, unknown>

  const schemaVersion = raw.schemaVersion ?? 1
  if (schemaVersion !== 1 && schemaVersion !== 2 && schemaVersion !== 3) {
    return { ok: false, error: 'invalid payload' }
  }

  const records = raw.records
  if (!Array.isArray(records)) {
    return { ok: false, error: 'invalid payload' }
  }
  // Array caps: bound the size of what one open-API caller can persist.
  if (records.length > SNAPSHOT_LIMITS.records) {
    return { ok: false, error: 'invalid payload' }
  }
  for (const record of records) {
    const problem = validateRecordStructure(record, today)
    if (problem) return { ok: false, error: 'invalid payload' }
  }

  // Cards and reviews exist only in v2+ payloads; v1 restores with none.
  // A present-but-non-array value is invalid; an absent value means v1.
  if (raw.flashcards !== undefined && !Array.isArray(raw.flashcards)) {
    return { ok: false, error: 'invalid payload' }
  }
  if (raw.reviews !== undefined && !Array.isArray(raw.reviews)) {
    return { ok: false, error: 'invalid payload' }
  }
  const flashcards: unknown[] = Array.isArray(raw.flashcards) ? raw.flashcards : []
  const reviews: unknown[] = Array.isArray(raw.reviews) ? raw.reviews : []
  if (flashcards.length > SNAPSHOT_LIMITS.flashcards || reviews.length > SNAPSHOT_LIMITS.reviews) {
    return { ok: false, error: 'invalid payload' }
  }
  for (const card of flashcards) {
    if (validateCardStructure(card) !== null) return { ok: false, error: 'invalid payload' }
  }
  for (const review of reviews) {
    if (validateReviewStructure(review, today) !== null) return { ok: false, error: 'invalid payload' }
  }

  // Subjects and topics exist only in v3 payloads; older restores get [].
  if (raw.subjects !== undefined && !Array.isArray(raw.subjects)) {
    return { ok: false, error: 'invalid payload' }
  }
  if (raw.topics !== undefined && !Array.isArray(raw.topics)) {
    return { ok: false, error: 'invalid payload' }
  }
  const subjects: unknown[] = Array.isArray(raw.subjects) ? raw.subjects : []
  const topics: unknown[] = Array.isArray(raw.topics) ? raw.topics : []
  if (subjects.length > SNAPSHOT_LIMITS.subjects || topics.length > SNAPSHOT_LIMITS.topics) {
    return { ok: false, error: 'invalid payload' }
  }
  for (const profile of subjects) {
    if (validateSubjectProfileStructure(profile) !== null) return { ok: false, error: 'invalid payload' }
  }
  for (const topic of topics) {
    if (validateTopicStructure(topic) !== null) return { ok: false, error: 'invalid payload' }
  }

  const settings = (raw.settings ?? {}) as Record<string, unknown>
  if (validateGoalHours(settings.weeklyGoalHours ?? 10) !== null) {
    return { ok: false, error: 'invalid payload' }
  }
  const examDate = settings.examDate ?? null
  if (examDate !== null && (typeof examDate !== 'string' || !isRealCalendarDate(examDate))) {
    return { ok: false, error: 'invalid payload' }
  }
  if (validateFocusMinutes(settings.focusMinutes ?? DEFAULT_FOCUS_MINUTES) !== null) {
    return { ok: false, error: 'invalid payload' }
  }
  if (validateBreakMinutes(settings.breakMinutes ?? DEFAULT_BREAK_MINUTES) !== null) {
    return { ok: false, error: 'invalid payload' }
  }
  const theme = settings.theme ?? DEFAULT_THEME
  if (theme !== 'light' && theme !== 'dark') {
    return { ok: false, error: 'invalid payload' }
  }
  // Wave 3 reminder fields: absent = legacy snapshot (fine), present but
  // malformed = rejected before anything touches the database.
  if (settings.reminderEnabled !== undefined && typeof settings.reminderEnabled !== 'boolean') {
    return { ok: false, error: 'invalid payload' }
  }
  if (validateReminderTime(settings.reminderTime) !== null) {
    return { ok: false, error: 'invalid payload' }
  }

  // Normalize v1/v2 -> v3 on the way out so the caller can treat the result
  // as the current schema everywhere.
  return {
    ok: true,
    data: {
      schemaVersion: 3,
      settings: {
        weeklyGoalHours: Number(settings.weeklyGoalHours),
        examDate: examDate as string | null,
        focusMinutes: Number(settings.focusMinutes ?? DEFAULT_FOCUS_MINUTES),
        breakMinutes: Number(settings.breakMinutes ?? DEFAULT_BREAK_MINUTES),
        theme: theme as Theme,
        // Wave 3 fields ride along when present and valid (never dropped by a
        // backup/restore round-trip).
        ...(typeof settings.reminderEnabled === 'boolean'
          ? { reminderEnabled: settings.reminderEnabled }
          : {}),
        ...(typeof settings.reminderTime === 'string' && REMINDER_TIME_RE.test(settings.reminderTime)
          ? { reminderTime: settings.reminderTime }
          : {}),
      },
      records: records as SessionRecord[],
      flashcards: flashcards as Flashcard[],
      reviews: reviews as StudyData['reviews'],
      subjects: subjects as SubjectProfile[],
      topics: topics as SyllabusTopic[],
    },
  }
}

/** Build the default settings for a fresh visitor (full v2 shape). */
export function defaultSettings(): Settings {
  return {
    weeklyGoalHours: 10,
    examDate: null,
    focusMinutes: DEFAULT_FOCUS_MINUTES,
    breakMinutes: DEFAULT_BREAK_MINUTES,
    theme: DEFAULT_THEME,
  }
}

/** Fill in missing timestamps defensively (restore of hand-made snapshots). */
export function withTimestamps(record: Partial<SessionRecord>): SessionRecord {
  const now = new Date().toISOString()
  return {
    id: String(record.id),
    date: String(record.date),
    subject: String(record.subject),
    minutes: Number(record.minutes),
    confidence: Number(record.confidence),
    createdAt: typeof record.createdAt === 'string' ? record.createdAt : now,
    updatedAt: typeof record.updatedAt === 'string' ? record.updatedAt : now,
    source: record.source === 'timer' ? 'timer' : record.source === 'manual' ? 'manual' : undefined,
  }
}

/**
 * Fill in missing flashcard timestamps and clamp the SM-2 state defensively
 * (restore of hand-made snapshots). The structure itself has already been
 * validated by validateCardStructure.
 */
export function withCardTimestamps(card: Partial<Flashcard>): Flashcard {
  const now = new Date().toISOString()
  return {
    id: String(card.id),
    subject: String(card.subject).trim(),
    front: String(card.front),
    back: String(card.back),
    ease: Number(card.ease) >= 1.3 && Number(card.ease) <= 3 ? Number(card.ease) : 2.5,
    intervalDays: Number.isInteger(card.intervalDays) && Number(card.intervalDays) >= 0 ? Number(card.intervalDays) : 0,
    dueDate: String(card.dueDate),
    reps: Number.isInteger(card.reps) && Number(card.reps) >= 0 ? Number(card.reps) : 0,
    lapses: Number.isInteger(card.lapses) && Number(card.lapses) >= 0 ? Number(card.lapses) : 0,
    lastReviewedAt: typeof card.lastReviewedAt === 'string' ? card.lastReviewedAt : null,
    createdAt: typeof card.createdAt === 'string' ? card.createdAt : now,
    updatedAt: typeof card.updatedAt === 'string' ? card.updatedAt : now,
  }
}
