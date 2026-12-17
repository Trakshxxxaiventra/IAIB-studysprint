// The demo seed (blueprint Section 12.2, extended by the Pro tier). The "Load
// demo data" button seeds these FICTIONAL records relative to the day it is
// pressed, so the neglect alert ("Science", 3 days) and the target-gap alert
// ("7 hours short") always fire on first load. Subjects mirror the official
// example journey (Riya).
//
// The SESSION seeds are byte-identical to the original build (same offsets,
// subjects, minutes and confidences) - the hand-verified dashboard numbers
// (3 h in the window, Maths 105 / Science 45 / English 30, weakest = Science,
// 3 of 10 hours, both alerts verbatim) still hold exactly. The Pro additions
// (flashcards + review log + varied log-hours) change none of that; they just
// make the Focus, Cards, Coach and Insights tabs demo-ready too.

import type { CardRating, Flashcard, StudyData, SubjectProfile, SyllabusTopic } from './types.ts'
import { addDays, todayStr } from './week.ts'

interface DemoSeed {
  offsetDays: number
  subject: string
  minutes: number
  confidence: number
  /** Local time-of-day the session was logged at ('HH:MM') - for Insights. */
  at: string
}

// Offset (days from today) | Subject | Minutes | Confidence | In window?
//   0  Maths    60  4  yes   (logged 07:40 - earns the Early Bird badge)
//   2  English  30  3  yes   (logged 16:10)
//   3  Science  45  2  yes   (logged 22:15 - earns the Night Owl badge)
//   5  Maths    45  3  yes   (logged 18:00)
//   7  History  30  3  no    (logged 18:00)
//   8  Science  60  2  no    (logged 20:00)
//   9  Maths    90  4  no    (logged 09:00)
const DEMO_SEEDS: DemoSeed[] = [
  { offsetDays: 0, subject: 'Maths', minutes: 60, confidence: 4, at: '07:40' },
  { offsetDays: 2, subject: 'English', minutes: 30, confidence: 3, at: '16:10' },
  { offsetDays: 3, subject: 'Science', minutes: 45, confidence: 2, at: '22:15' },
  { offsetDays: 5, subject: 'Maths', minutes: 45, confidence: 3, at: '18:00' },
  { offsetDays: 7, subject: 'History', minutes: 30, confidence: 3, at: '18:00' },
  { offsetDays: 8, subject: 'Science', minutes: 60, confidence: 2, at: '20:00' },
  { offsetDays: 9, subject: 'Maths', minutes: 90, confidence: 4, at: '09:00' },
]

interface DemoCard {
  subject: string
  front: string
  back: string
  /** Days from today the card is due (negative = overdue). */
  dueIn: number
  ease: number
  intervalDays: number
  reps: number
  lapses: number
  lastReviewedOffset: number | null
}

// Six cards across three decks: four due today (three fresh, one overdue), one
// in three days, and one already pushed to a 21-day interval (mastered), so
// the review queue, the mastery stat and the "It Sticks" badge all light up.
const DEMO_CARDS: DemoCard[] = [
  { subject: 'Maths', front: 'What is 7 x 8?', back: '56', dueIn: 0, ease: 2.5, intervalDays: 0, reps: 0, lapses: 0, lastReviewedOffset: null },
  { subject: 'Maths', front: 'Solve for x: 3x + 9 = 24', back: 'x = 5', dueIn: 0, ease: 2.5, intervalDays: 1, reps: 1, lapses: 0, lastReviewedOffset: 1 },
  { subject: 'Science', front: 'What is H2O commonly called?', back: 'Water', dueIn: -1, ease: 2.36, intervalDays: 6, reps: 2, lapses: 1, lastReviewedOffset: 7 },
  { subject: 'Science', front: "Newton's second law of motion?", back: 'F = ma (force = mass x acceleration)', dueIn: 3, ease: 2.64, intervalDays: 9, reps: 3, lapses: 0, lastReviewedOffset: 6 },
  { subject: 'English', front: "What is the past tense of 'go'?", back: 'went', dueIn: 0, ease: 2.5, intervalDays: 0, reps: 0, lapses: 0, lastReviewedOffset: null },
  { subject: 'English', front: "Give a synonym for 'begin'", back: 'start (also: commence, initiate)', dueIn: 21, ease: 2.5, intervalDays: 21, reps: 4, lapses: 0, lastReviewedOffset: 3 },
]

interface DemoReview {
  subject: string
  rating: CardRating
  offsetDays: number
  at: string
}

// Fifteen logged reviews over the last six days - feeds XP (the demo lands at
// exactly 99 XP, ONE short of Level 2: log any session and you level up on
// stage) and the review habit stats, without touching any session number.
const DEMO_REVIEWS: DemoReview[] = [
  { subject: 'English', rating: 'good', offsetDays: 0, at: '08:05' },
  { subject: 'Maths', rating: 'easy', offsetDays: 0, at: '08:12' },
  { subject: 'Science', rating: 'again', offsetDays: 1, at: '19:40' },
  { subject: 'Science', rating: 'good', offsetDays: 1, at: '19:45' },
  { subject: 'Maths', rating: 'good', offsetDays: 2, at: '17:20' },
  { subject: 'English', rating: 'hard', offsetDays: 2, at: '17:30' },
  { subject: 'Science', rating: 'easy', offsetDays: 3, at: '14:00' },
  { subject: 'Maths', rating: 'good', offsetDays: 3, at: '14:05' },
  { subject: 'Science', rating: 'again', offsetDays: 3, at: '14:10' },
  { subject: 'Maths', rating: 'good', offsetDays: 4, at: '15:00' },
  { subject: 'English', rating: 'good', offsetDays: 4, at: '15:05' },
  { subject: 'Maths', rating: 'again', offsetDays: 4, at: '15:10' },
  { subject: 'Science', rating: 'hard', offsetDays: 5, at: '16:00' },
  { subject: 'Maths', rating: 'good', offsetDays: 5, at: '16:05' },
  { subject: 'Science', rating: 'good', offsetDays: 5, at: '16:12' },
]

function makeId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID()
  return `id-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
}

// Wave 2 (schema v3) seeds: subject colors (so charts and deck chips light up
// immediately) and a partly-finished syllabus so the Syllabus tab demos well.
const DEMO_PROFILES: Array<SubjectProfile> = [
  { key: 'maths', name: 'Maths', color: '#4f46e5', weeklyGoalMinutes: 300 },
  { key: 'science', name: 'Science', color: '#0284c7', weeklyGoalMinutes: 240 },
  { key: 'english', name: 'English', color: '#e11d48', weeklyGoalMinutes: null },
  { key: 'history', name: 'History', color: '#d97706', weeklyGoalMinutes: null },
]

interface DemoTopic {
  subject: string
  title: string
  done: boolean
  /** Days before today the chapter was completed (ignored when not done). */
  completedOffset: number | null
}

const DEMO_TOPICS: DemoTopic[] = [
  { subject: 'Maths', title: 'Algebra basics', done: true, completedOffset: 9 },
  { subject: 'Maths', title: 'Quadratic equations', done: true, completedOffset: 6 },
  { subject: 'Maths', title: 'Trigonometry', done: false, completedOffset: null },
  { subject: 'Maths', title: 'Introduction to calculus', done: false, completedOffset: null },
  { subject: 'Science', title: "Newton's laws of motion", done: true, completedOffset: 4 },
  { subject: 'Science', title: 'Chemical reactions', done: false, completedOffset: null },
  { subject: 'Science', title: 'Cell biology', done: false, completedOffset: null },
  { subject: 'English', title: 'Tenses', done: true, completedOffset: 2 },
  { subject: 'English', title: 'Essay structure', done: false, completedOffset: null },
  { subject: 'History', title: 'World War II', done: false, completedOffset: null },
]

/** Build the full demo snapshot for the given "today" (local YYYY-MM-DD). */
export function buildDemoData(today: string = todayStr()): StudyData {
  const records = DEMO_SEEDS.map((seed, i) => {
    const date = addDays(today, -seed.offsetDays)
    // Local wall-clock timestamps (varied hours on purpose - see the table
    // above); order within a date stays stable via the i minutes offset.
    const localMs = new Date(`${date}T${seed.at}:00`).getTime() - i * 60_000
    const created = new Date(localMs).toISOString()
    return {
      id: makeId(),
      date,
      subject: seed.subject,
      minutes: seed.minutes,
      confidence: seed.confidence,
      createdAt: created,
      updatedAt: created,
    }
  })

  const cardBase = new Date(`${today}T12:00:00`).getTime()
  const flashcards: Flashcard[] = DEMO_CARDS.map((card) => {
    const created = new Date(cardBase - 3 * 86_400_000).toISOString()
    const lastReviewedAt =
      card.lastReviewedOffset === null
        ? null
        : new Date(cardBase - card.lastReviewedOffset * 86_400_000).toISOString()
    return {
      id: makeId(),
      subject: card.subject,
      front: card.front,
      back: card.back,
      ease: card.ease,
      intervalDays: card.intervalDays,
      dueDate: addDays(today, card.dueIn),
      reps: card.reps,
      lapses: card.lapses,
      lastReviewedAt,
      createdAt: created,
      updatedAt: lastReviewedAt ?? created,
    }
  })

  const reviews: StudyData['reviews'] = DEMO_REVIEWS.map((review) => {
    const date = addDays(today, -review.offsetDays)
    const created = new Date(`${date}T${review.at}:00`).toISOString()
    return {
      id: makeId(),
      // Point at the demo card of the same subject (first match is fine for a
      // fictional log; nothing reads cardId except structure validation).
      cardId: flashcards.find((c) => c.subject === review.subject)?.id ?? flashcards[0].id,
      subject: review.subject,
      rating: review.rating,
      date,
      createdAt: created,
    }
  })

  const topics: SyllabusTopic[] = DEMO_TOPICS.map((topic) => {
    const created = new Date(cardBase - 10 * 86_400_000).toISOString()
    return {
      id: makeId(),
      subject: topic.subject,
      title: topic.title,
      done: topic.done,
      createdAt: created,
      completedAt:
        topic.completedOffset === null
          ? null
          : new Date(cardBase - topic.completedOffset * 86_400_000).toISOString(),
    }
  })

  return {
    schemaVersion: 3,
    settings: {
      weeklyGoalHours: 10,
      examDate: null,
      focusMinutes: 25,
      breakMinutes: 5,
      theme: 'light',
    },
    records,
    flashcards,
    reviews,
    subjects: DEMO_PROFILES.map((p) => ({ ...p })),
    topics,
  }
}
