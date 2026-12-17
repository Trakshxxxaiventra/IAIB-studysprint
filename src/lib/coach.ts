// The rule-based AI coach (blueprint Section 10.1 B1 / 10.2). Deterministic -
// no LLM involved. The client posts a summary the app has already computed
// (weakest subject, neglect list, hours short, goal reached, exam countdown)
// and the server composes concrete suggestions R1-R4. The README states
// plainly that the coach is rule-based.

import { formatHours, formatMinutes } from './format.ts'

/** The dashboard summary posted to /api/coach. */
export interface CoachSummary {
  weakestSubject: { subject: string; confidence: number } | null
  neglectList: { subject: string; days: number }[]
  remainingMinutes: number
  goalReached: boolean
  daysToExam: number | null
  goalHours: number
  /** Pro signals (optional so the original rule table and tests are unchanged). */
  streakDays?: number
  level?: number
  levelName?: string
  dueCards?: number
  totalCards?: number
  totalReviews?: number
}

export interface CoachSuggestion {
  rule: 'R1' | 'R2' | 'R3' | 'R4'
  text: string
}

/** The pure rule table - same rules on any machine, no randomness. */
export function coachSuggestions(summary: CoachSummary): CoachSuggestion[] {
  const out: CoachSuggestion[] = []

  // R1 (weakest): "{subject} confidence is {c} - plan 30 minutes of {subject} tonight."
  if (summary.weakestSubject) {
    out.push({
      rule: 'R1',
      text: `${summary.weakestSubject.subject} confidence is ${summary.weakestSubject.confidence} - plan 30 minutes of ${summary.weakestSubject.subject} tonight.`,
    })
  }

  // R2 (neglect): "{subject} hasn't been revised for {n} days - schedule a short revision session."
  for (const n of summary.neglectList.slice(0, 3)) {
    out.push({
      rule: 'R2',
      text: `${n.subject} hasn't been revised for ${n.days} days - schedule a short revision session.`,
    })
  }

  // R3 (gap): with an exam date, pace to the exam; otherwise pace across 7 days.
  if (!summary.goalReached && summary.remainingMinutes > 0) {
    if (summary.daysToExam !== null && summary.daysToExam > 0) {
      const daily = summary.remainingMinutes / summary.daysToExam
      out.push({
        rule: 'R3',
        text: `You're ${formatMinutes(summary.remainingMinutes)} short with ${summary.daysToExam} days to your exam - about ${formatHours(daily / 60)} a day keeps you on target.`,
      })
    } else {
      const daily = summary.remainingMinutes / 7
      out.push({
        rule: 'R3',
        text: `You're ${formatMinutes(summary.remainingMinutes)} short of this week's target - about ${formatHours(daily / 60)} a day keeps you on target.`,
      })
    }
  }

  // R4 (success): "Target reached - consider raising your goal."
  if (summary.goalReached) {
    out.push({
      rule: 'R4',
      text: 'Target reached - consider raising your goal.',
    })
  }

  return out
}
