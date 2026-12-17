// POST /api/coach/plan - the AI study-plan generator (Pro tier). The client
// sends the same CoachSummary signals the chat uses plus the per-subject week
// stats, a plan length and today's date; the LLM returns a structured, day-by-
// day plan as JSON. The server normalizes it through the SAME normalizePlan()
// the client uses to persist it, so nothing malformed can reach the UI.
//
// Honest failure: 502/503 with a readable error; the client keeps any existing
// plan untouched.

import { NextRequest, NextResponse } from 'next/server'
import ZAI from 'z-ai-web-dev-sdk'
import { bodyTooLarge, rateLimit } from '@/lib/api-guards'
import type { CoachSummary } from '@/lib/coach'
import { normalizePlan, type StudyPlan } from '@/lib/plan'

export const maxDuration = 60

/** 10 plans per minute per IP; signals are far under 100 KB. */
const RATE_LIMIT = 10
const MAX_BODY_BYTES = 100_000

const MIN_DAYS = 3
const MAX_DAYS = 14

interface SubjectSignal {
  subject: string
  minutes: number
  averageConfidence: number
}

function clampDays(raw: unknown): number | null {
  const n = Number(raw)
  if (!Number.isInteger(n) || n < MIN_DAYS || n > MAX_DAYS) return null
  return n
}

function cleanSubject(raw: unknown): SubjectSignal | null {
  if (typeof raw !== 'object' || raw === null) return null
  const s = raw as Record<string, unknown>
  if (typeof s.subject !== 'string' || !s.subject.trim()) return null
  return {
    subject: s.subject.trim().slice(0, 100),
    minutes: typeof s.minutes === 'number' && Number.isFinite(s.minutes) ? Math.max(0, Math.round(s.minutes)) : 0,
    averageConfidence:
      typeof s.averageConfidence === 'number' && Number.isFinite(s.averageConfidence)
        ? Math.min(5, Math.max(1, s.averageConfidence))
        : 3,
  }
}

function extractJsonObject(text: string): Record<string, unknown> | null {
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start === -1 || end === -1 || end <= start) return null
  try {
    const parsed = JSON.parse(text.slice(start, end + 1))
    return typeof parsed === 'object' && parsed !== null ? parsed : null
  } catch {
    return null
  }
}

export async function POST(request: NextRequest) {
  if (!rateLimit(request, 'coach-plan', RATE_LIMIT)) {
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

  const { summary, subjects, planDays, todayISO, goalHours, examDate, notes } = (body ?? {}) as {
    summary?: CoachSummary
    subjects?: unknown[]
    planDays?: number
    todayISO?: string
    goalHours?: number
    examDate?: string | null
    notes?: string
  }

  const days = clampDays(planDays)
  if (days === null) {
    return NextResponse.json(
      { ok: false, error: `Pick a plan length between ${MIN_DAYS} and ${MAX_DAYS} days.` },
      { status: 400 }
    )
  }

  const cleanSubjects = Array.isArray(subjects)
    ? subjects.map(cleanSubject).filter((s): s is SubjectSignal => s !== null)
    : []

  try {
    const zai = await ZAI.create()
    const completion = await zai.chat.completions.create({
      messages: [
        {
          role: 'assistant',
          content: [
            'You are StudySprint Coach, an expert study planner. Build a day-by-day study plan for THIS student from their live dashboard signals.',
            'Rules:',
            '- Return ONLY JSON, shaped exactly: {"title": string, "days": [{"label": string, "focus": string, "tasks": [{"text": string, "minutes": number}]}]}.',
            `- The "days" array must contain exactly ${days} items, one per calendar day starting today.`,
            '- Every label is the day plus a real weekday-date like "Day 1 - Mon 9 Dec" (use the starting date the student gives you and count forward; do not invent a year).',
            '- Each day has a short "focus" (one subject area + why, e.g. "Science - repair the weakest topic") and 2-4 concrete "tasks".',
            '- Each task: one clear action with suggested minutes (20-90). Mix study blocks, flashcard reviews of due cards, and one lighter recap or practice task.',
            '- Prioritise the weakest and neglected subjects from the signals; do NOT ignore stronger ones entirely.',
            examDate ? `- The exam is on ${examDate} - pace the plan so all subjects get a pass before it.` : '- No exam date is set; build a sustainable rhythm.',
            `- The weekly goal is ${goalHours ?? 10} hours.`,
            '- Never invent grades, scores or data that is not in the signals.',
          ].join('\n'),
        },
        {
          role: 'user',
          content: JSON.stringify({
            summary: summary ?? {},
            subjectsThisWeek: cleanSubjects,
            planDays: days,
            startingDate: typeof todayISO === 'string' ? todayISO : new Date().toISOString(),
            examDate: examDate ?? null,
            studentNotes: typeof notes === 'string' ? notes.trim().slice(0, 400) : '',
          }),
        },
      ],
      thinking: { type: 'disabled' },
    })

    const reply = completion.choices[0]?.message?.content?.trim()
    if (!reply) {
      return NextResponse.json(
        { ok: false, error: 'the coach did not return a plan' },
        { status: 503 }
      )
    }

    const parsed = extractJsonObject(reply)
    const plan: StudyPlan | null = parsed ? normalizePlan({ ...parsed, createdAt: new Date().toISOString() }) : null
    if (!plan) {
      return NextResponse.json(
        { ok: false, error: 'the plan came back unreadable - try again' },
        { status: 502 }
      )
    }

    return NextResponse.json({ ok: true, plan })
  } catch {
    return NextResponse.json({ ok: false, error: 'plan generator unavailable' }, { status: 503 })
  }
}
