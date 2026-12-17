// POST /api/coach/review - the AI weekly-review generator (Wave 3). The client
// sends the same CoachSummary signals the coach chat uses plus the raw week
// numbers (this week vs last week, best day, top subject); the LLM writes a
// short, warm, data-grounded paragraph about THIS student's week. The server
// normalizes the reply through the SAME normalizeReview() the client uses to
// persist it, so nothing malformed can reach the UI.
//
// Honest failure: 400 for an unparseable body, 503 with a readable error when
// the model is unreachable or writes nothing. The client then falls back to the
// deterministic rule table locally (buildRuleReview) - offline never blocks the
// review.
//
// Note: no `export const runtime` here on purpose - cacheComponents forbids
// per-route runtime overrides, and the Node.js default is what the z-ai SDK
// needs.

import { NextRequest, NextResponse } from 'next/server'
import ZAI from 'z-ai-web-dev-sdk'
import { bodyTooLarge, rateLimit } from '@/lib/api-guards'
import type { CoachSummary } from '@/lib/coach'
import { normalizeReview, type ReviewSignals } from '@/lib/review'

export const maxDuration = 60

/** 10 reviews per minute per IP; the week numbers are far under 100 KB. */
const RATE_LIMIT = 10
const MAX_BODY_BYTES = 100_000

// Hard ceilings for every cleaned number: one week of minutes, one week of
// study days, and a generous cap for day counters that can legitimately exceed
// a week (exam countdown, neglect age, streak). A hostile or corrupt payload
// can never push absurd values into the prompt.
const MAX_MINUTES = 10_080
const MAX_WEEK_DAYS = 7
const MAX_DAY_COUNT = 3_650
const MAX_COUNT = 1_000_000

/** Clamp any raw value into a sane whole-number range; junk falls back. */
function clampInt(raw: unknown, min: number, max: number, fallback: number): number {
  if (raw === null || raw === undefined) return fallback
  const n = Number(raw)
  if (!Number.isFinite(n)) return fallback
  return Math.min(max, Math.max(min, Math.round(n)))
}

/** Names are trimmed and capped; non-strings come back empty. */
function cleanText(raw: unknown, max = 100): string {
  return typeof raw === 'string' ? raw.trim().slice(0, max) : ''
}

function cleanOptionalText(raw: unknown, max = 100): string | null {
  const s = cleanText(raw, max)
  return s ? s : null
}

// A missing summary never crashes the route: the review is simply written
// from the week numbers alone, with these honest empty defaults.
const EMPTY_SUMMARY: CoachSummary = {
  weakestSubject: null,
  neglectList: [],
  remainingMinutes: 0,
  goalReached: false,
  daysToExam: null,
  goalHours: 10,
}

/** cleanSubject-style per-field cleaning: one bad field never breaks the rest. */
function cleanSummary(raw: unknown): CoachSummary {
  if (typeof raw !== 'object' || raw === null) return EMPTY_SUMMARY
  const s = raw as Record<string, unknown>

  const weakestRaw =
    typeof s.weakestSubject === 'object' && s.weakestSubject !== null
      ? (s.weakestSubject as Record<string, unknown>)
      : null
  const weakestSubject =
    weakestRaw && typeof weakestRaw.subject === 'string' && weakestRaw.subject.trim()
      ? {
          subject: weakestRaw.subject.trim().slice(0, 100),
          confidence: clampInt(weakestRaw.confidence, 1, 5, 3),
        }
      : null

  const neglectList: CoachSummary['neglectList'] = Array.isArray(s.neglectList)
    ? s.neglectList
        .map((item): { subject: string; days: number } | null => {
          if (typeof item !== 'object' || item === null) return null
          const n = item as Record<string, unknown>
          const subject = cleanOptionalText(n.subject)
          if (!subject) return null
          return { subject, days: clampInt(n.days, 0, MAX_DAY_COUNT, 0) }
        })
        .filter((n): n is { subject: string; days: number } => n !== null)
        .slice(0, 10)
    : []

  return {
    weakestSubject,
    neglectList,
    remainingMinutes: clampInt(s.remainingMinutes, 0, MAX_MINUTES, 0),
    goalReached: s.goalReached === true,
    daysToExam:
      typeof s.daysToExam === 'number' && Number.isFinite(s.daysToExam)
        ? clampInt(s.daysToExam, 0, MAX_DAY_COUNT, 0)
        : null,
    goalHours: clampInt(s.goalHours, 1, 168, 10),
    // Pro signals ride along when present; absent fields read as zero/empty
    // and the model simply does not mention them.
    streakDays: clampInt(s.streakDays, 0, MAX_DAY_COUNT, 0),
    level: clampInt(s.level, 1, 99, 1),
    levelName: cleanText(s.levelName),
    dueCards: clampInt(s.dueCards, 0, MAX_COUNT, 0),
    totalCards: clampInt(s.totalCards, 0, MAX_COUNT, 0),
    totalReviews: clampInt(s.totalReviews, 0, MAX_COUNT, 0),
  }
}

function cleanSignals(raw: unknown): ReviewSignals {
  if (typeof raw !== 'object' || raw === null) {
    // A wholly missing signals object still writes a review from zeros -
    // the route must not crash on a thin payload.
    return {
      summary: cleanSummary(undefined),
      thisWeekMinutes: 0,
      lastWeekMinutes: 0,
      daysStudiedThisWeek: 0,
      bestDayDate: null,
      bestDayMinutes: null,
      topSubjectName: null,
      topSubjectMinutes: 0,
    }
  }
  const s = raw as Record<string, unknown>
  return {
    summary: cleanSummary(s.summary),
    thisWeekMinutes: clampInt(s.thisWeekMinutes, 0, MAX_MINUTES, 0),
    lastWeekMinutes: clampInt(s.lastWeekMinutes, 0, MAX_MINUTES, 0),
    daysStudiedThisWeek: clampInt(s.daysStudiedThisWeek, 0, MAX_WEEK_DAYS, 0),
    bestDayDate: cleanOptionalText(s.bestDayDate, 10),
    bestDayMinutes:
      typeof s.bestDayMinutes === 'number' && Number.isFinite(s.bestDayMinutes)
        ? clampInt(s.bestDayMinutes, 0, MAX_MINUTES, 0)
        : null,
    topSubjectName: cleanOptionalText(s.topSubjectName),
    topSubjectMinutes: clampInt(s.topSubjectMinutes, 0, MAX_MINUTES, 0),
  }
}

export async function POST(request: NextRequest) {
  if (!rateLimit(request, 'coach-review', RATE_LIMIT)) {
    return NextResponse.json({ ok: false, error: 'too many requests' }, { status: 429 })
  }
  if (bodyTooLarge(request, MAX_BODY_BYTES)) {
    return NextResponse.json({ ok: false, error: 'payload too large' }, { status: 413 })
  }
  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ ok: false, error: 'invalid payload' }, { status: 400 })
  }

  const { signals, todayISO } = (body ?? {}) as {
    signals?: unknown
    todayISO?: unknown
  }

  const clean = cleanSignals(signals)
  const today =
    typeof todayISO === 'string' && todayISO.trim()
      ? todayISO.trim().slice(0, 40)
      : new Date().toISOString()

  try {
    const zai = await ZAI.create()
    const completion = await zai.chat.completions.create({
      messages: [
        {
          role: 'assistant',
          content: [
            'You are StudySprint Coach writing THIS student\'s weekly review.',
            'Rules:',
            '- 3-5 short sentences, at most about 120 words.',
            '- Plain text only - no markdown, no headings, no emoji, no lists.',
            '- Second person, warm but honest, encouraging tone.',
            '- Use ONLY the numbers and subjects in the provided signals, never invent data, never invent grades or scores.',
            '- Mention this week\'s total hours and the comparison with last week.',
            '- Mention their strongest/top subject.',
            '- Mention the weakest or neglected subject if the signals show one.',
            '- Mention goal pacing and the streak when notable.',
            '- End with exactly ONE concrete, specific suggestion for the coming week.',
          ].join('\n'),
        },
        {
          role: 'user',
          content: JSON.stringify({ signals: clean, todayISO: today }),
        },
      ],
      thinking: { type: 'disabled' },
    })

    const reply = completion.choices[0]?.message?.content?.trim() ?? ''
    // The SAME normalizeReview the client persists through: it trims, clamps
    // to 1200 chars and rejects an empty reply in exactly one place.
    const review = normalizeReview({
      createdAt: new Date().toISOString(),
      text: reply,
      source: 'ai',
    })
    if (!review) {
      return NextResponse.json(
        { ok: false, error: 'the coach did not write a review' },
        { status: 503 }
      )
    }

    return NextResponse.json({ ok: true, review })
  } catch {
    return NextResponse.json({ ok: false, error: 'review generator unavailable' }, { status: 503 })
  }
}
