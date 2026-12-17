// POST /api/coach - the rule-based AI coach (blueprint Section 10.2).
// Reads the three signals the app already computes (weakest subject, neglect
// list, hours short) and composes concrete suggestions server-side. No LLM is
// involved; the rules are deterministic and the README says so.

import { NextRequest, NextResponse } from 'next/server'
import { coachSuggestions, type CoachSummary } from '@/lib/coach'
import { bodyTooLarge, rateLimit } from '@/lib/api-guards'

/** 120/min: the dashboard calls it once per load - spam still trips it. */
const RATE_LIMIT = 120

export async function POST(request: NextRequest) {
  if (!rateLimit(request, 'coach-rules', RATE_LIMIT)) {
    return NextResponse.json({ ok: false, error: 'too many requests' }, { status: 429 })
  }
  if (bodyTooLarge(request, 20_000)) {
    return NextResponse.json({ ok: false, error: 'payload too large' }, { status: 413 })
  }
  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ ok: false, error: 'invalid summary' }, { status: 400 })
  }

  const summary = body as Partial<CoachSummary>
  if (
    typeof summary !== 'object' ||
    summary === null ||
    !Array.isArray(summary.neglectList) ||
    typeof summary.remainingMinutes !== 'number' ||
    typeof summary.goalReached !== 'boolean' ||
    typeof summary.goalHours !== 'number' ||
    (summary.daysToExam !== null && typeof summary.daysToExam !== 'number')
  ) {
    return NextResponse.json({ ok: false, error: 'invalid summary' }, { status: 400 })
  }

  const suggestions = coachSuggestions(summary as CoachSummary)
  return NextResponse.json({
    ok: true,
    suggestions,
    // Honest disclosure travels with the response.
    engine: 'rule-based',
  })
}
