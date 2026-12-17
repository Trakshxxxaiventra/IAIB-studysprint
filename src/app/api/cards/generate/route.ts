// POST /api/cards/generate - the AI Card Forge (Pro tier). The client sends a
// subject (deck), a topic or raw notes, and a card count; the server asks the
// LLM (GLM via the z-ai SDK) for atomic question/answer flashcards and returns
// them as JSON. Every card is validated against the SAME rules the manual card
// form uses before it leaves the server, so the client can add them through
// the plain addCard path - generated cards are first-class SM-2 citizens.
//
// Honest failure: if the model is unreachable or returns junk, the route says
// so with 502/503 and the client keeps its local form state intact.

import { NextRequest, NextResponse } from 'next/server'
import ZAI from 'z-ai-web-dev-sdk'
import { bodyTooLarge, rateLimit } from '@/lib/api-guards'

export const maxDuration = 60

interface ForgeCard {
  front: string
  back: string
}

const MIN_COUNT = 3
const MAX_COUNT = 15
const MAX_TOPIC_CHARS = 4000
const MAX_CARD_CHARS = 500

function clampCount(raw: unknown): number | null {
  const n = Number(raw)
  if (!Number.isInteger(n) || n < MIN_COUNT || n > MAX_COUNT) return null
  return n
}

/**
 * Robust JSON extraction: the model is asked for a bare array, but replies can
 * still arrive fenced (```json ... ```), so strip fences and slice from the
 * first '[' to the last ']' before parsing.
 */
function extractJsonArray(text: string): unknown[] | null {
  const start = text.indexOf('[')
  const end = text.lastIndexOf(']')
  if (start === -1 || end === -1 || end <= start) return null
  const slice = text.slice(start, end + 1)
  try {
    const parsed = JSON.parse(slice)
    return Array.isArray(parsed) ? parsed : null
  } catch {
    return null
  }
}

function validCard(raw: unknown): ForgeCard | null {
  if (typeof raw !== 'object' || raw === null) return null
  const c = raw as Record<string, unknown>
  if (typeof c.front !== 'string' || typeof c.back !== 'string') return null
  const front = c.front.trim()
  const back = c.back.trim()
  if (!front || !back) return null
  if (front.length > MAX_CARD_CHARS || back.length > MAX_CARD_CHARS) return null
  return { front, back }
}

export async function POST(request: NextRequest) {
  if (!rateLimit(request, 'cards-generate', 10)) {
    return NextResponse.json({ ok: false, error: 'too many requests' }, { status: 429 })
  }
  // The route itself caps topic text at 20,000 chars; 100 KB of transport is
  // generous headroom for the JSON wrapper.
  if (bodyTooLarge(request, 100_000)) {
    return NextResponse.json({ ok: false, error: 'payload too large' }, { status: 413 })
  }
  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ ok: false, error: 'invalid payload' }, { status: 400 })
  }

  const { subject, topic, count } = (body ?? {}) as {
    subject?: string
    topic?: string
    count?: number
  }

  const deck = typeof subject === 'string' ? subject.trim().slice(0, 100) : ''
  const material = typeof topic === 'string' ? topic.trim().slice(0, MAX_TOPIC_CHARS) : ''
  const wanted = clampCount(count)

  if (!deck) {
    return NextResponse.json({ ok: false, error: 'Please enter a deck name.' }, { status: 400 })
  }
  if (!material) {
    return NextResponse.json(
      { ok: false, error: 'Please add a topic or some notes.' },
      { status: 400 }
    )
  }
  if (wanted === null) {
    return NextResponse.json(
      { ok: false, error: `Pick between ${MIN_COUNT} and ${MAX_COUNT} cards.` },
      { status: 400 }
    )
  }

  try {
    const zai = await ZAI.create()
    const completion = await zai.chat.completions.create({
      messages: [
        {
          role: 'assistant',
          content: [
            'You are the Card Forge, a flashcard generator inside a study app. Create spaced-repetition flashcards from the study material the student gives you.',
            'Rules:',
            '- Return ONLY a JSON array of objects, each exactly {"front": string, "back": string}. No markdown, no commentary.',
            '- Each card is ONE atomic fact: a crisp question on "front" (<= 300 chars), its short answer on "back" (<= 300 chars).',
            '- Cover the material broadly; never repeat the same fact twice, and never emit placeholder text.',
            '- Question style: "What is ...", "Define ...", "Why does ...". Answer style: the fact itself, no "The answer is".',
            `- Generate exactly ${wanted} cards.`,
          ].join('\n'),
        },
        {
          role: 'user',
          content: `Deck (subject): ${deck}\n\nStudy material (topic or notes):\n${material}`,
        },
      ],
      thinking: { type: 'disabled' },
    })

    const reply = completion.choices[0]?.message?.content?.trim()
    if (!reply) {
      return NextResponse.json({ ok: false, error: 'the forge came back empty' }, { status: 503 })
    }

    const rawList = extractJsonArray(reply)
    if (!rawList) {
      return NextResponse.json(
        { ok: false, error: 'the forge produced unreadable cards' },
        { status: 502 }
      )
    }

    const cards: ForgeCard[] = []
    const seen = new Set<string>()
    for (const raw of rawList) {
      const card = validCard(raw)
      if (!card) continue
      const key = card.front.toLowerCase()
      if (seen.has(key)) continue
      seen.add(key)
      cards.push(card)
      if (cards.length >= wanted) break
    }

    if (cards.length === 0) {
      return NextResponse.json(
        { ok: false, error: 'the forge produced no usable cards' },
        { status: 502 }
      )
    }

    return NextResponse.json({ ok: true, cards })
  } catch {
    return NextResponse.json({ ok: false, error: 'card forge unavailable' }, { status: 503 })
  }
}
