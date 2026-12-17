// POST /api/coach/ai - the Pro-tier LLM study coach (the "real AI" headline
// feature of the AI Buildathon). The client sends the chat history plus a
// summary of the signals the app has already computed (weakest subject,
// neglected subjects, hours short, exam countdown, streak, level, due cards).
// The server injects them as the system context so the model never has to
// guess - it answers about THIS student's actual data.
//
// Two response modes (same validation, same system prompt):
//   - body.stream === true  -> text/event-stream: tokens stream to the
//     browser as they are generated, so the reply starts appearing in well
//     under a second. Each SSE frame is `data: {"delta": "..."}`, the stream
//     ends with `data: [DONE]` (and `data: {"error": "..."}` on failure).
//   - otherwise (legacy)    -> one JSON body { ok, reply }.
//
// Honest disclosure (kept from the rule-based build): the offline dashboard
// tips remain rule-based (/api/coach); this route is a language model (GLM via
// the z-ai SDK), and the tab says so. If the LLM cannot be reached the client
// falls back to the rule table locally - the coach never blocks the app.

import { NextRequest, NextResponse } from 'next/server'
import ZAI from 'z-ai-web-dev-sdk'
import { bodyTooLarge, rateLimit } from '@/lib/api-guards'
import type { CoachSummary } from '@/lib/coach'

// Note: no `export const runtime` here on purpose - this app enables
// cacheComponents, which forbids per-route runtime overrides. Route handlers
// run on the Node.js runtime by default, which is what the z-ai SDK needs.

export const maxDuration = 60

/** 20 chats per minute per IP; the capped history is far under 200 KB. */
const RATE_LIMIT = 20
const MAX_BODY_BYTES = 200_000

interface ChatMessage {
  role: 'user' | 'assistant'
  content: string
}

/** Cap the history so a long chat can never blow the context window. */
const MAX_HISTORY = 20

function buildSystemPrompt(summary: Partial<CoachSummary> | undefined): string {
  const lines = [
    'You are StudySprint Coach, a warm, concrete study coach inside a study-tracking app for students. You are given the student\'s live dashboard signals as JSON.',
    'Rules:',
    '- Ground every answer in the JSON signals; quote the student\'s real numbers (subjects, hours, days).',
    '- confidence is a 1-5 self-rating (5 = solid), NOT out of 10.',
    '- Never invent data that is not in the signals or the conversation.',
    '- Be concrete and actionable: name subjects, minutes per day, which day to revise what.',
    '- Keep replies under 180 words, friendly and encouraging, no lecture mode.',
    '- End with exactly one clear next step the student can do today.',
    '- If the student asks something unrelated to studying, gently steer back to their study plan.',
    `Dashboard signals: ${JSON.stringify(summary)}`,
  ]
  return lines.join('\n')
}

function sanitizeInput(body: unknown): { clean: ChatMessage[]; summary: CoachSummary | undefined } | null {
  const { messages, summary } = (body ?? {}) as {
    messages?: ChatMessage[]
    summary?: CoachSummary
  }

  if (!Array.isArray(messages) || messages.length === 0) return null

  const clean: ChatMessage[] = messages
    .slice(-MAX_HISTORY)
    .filter(
      (m) =>
        m &&
        (m.role === 'user' || m.role === 'assistant') &&
        typeof m.content === 'string' &&
        m.content.trim().length > 0 &&
        m.content.length < 4000
    )

  if (clean.length === 0) return null
  return { clean, summary }
}

/** Encode one downstream SSE frame. */
function sseFrame(payload: unknown): Uint8Array {
  return new TextEncoder().encode(`data: ${JSON.stringify(payload)}\n\n`)
}

/**
 * Convert the upstream stream (OpenAI-style SSE, or plain text if the provider
 * answers text/plain) into our compact SSE. Emits `{"delta": "..."}` frames
 * and a final `[DONE]`.
 */
function upstreamToSse(upstream: ReadableStream<Uint8Array>): ReadableStream<Uint8Array> {
  const decoder = new TextDecoder()
  return new ReadableStream<Uint8Array>({
    async start(controller) {
      let buffer = ''
      let finished = false

      const finish = () => {
        if (finished) return
        finished = true
        controller.enqueue(sseFrame('[DONE]'))
        controller.close()
      }

      /** Feed one decoded upstream string through the tolerant parser. */
      const feed = (text: string) => {
        buffer += text
        // SSE frames are separated by a blank line.
        let sep = buffer.search(/\r?\n\r?\n/)
        while (sep !== -1) {
          const frame = buffer.slice(0, sep)
          buffer = buffer.slice(sep + (buffer[sep] === '\r' ? 4 : 2))
          sep = buffer.search(/\r?\n\r?\n/)
          for (const rawLine of frame.split(/\r?\n/)) {
            const line = rawLine.trim()
            if (!line) continue
            if (line.startsWith('data:')) {
              const payload = line.slice(5).trim()
              if (payload === '[DONE]') continue
              try {
                const parsed = JSON.parse(payload) as {
                  choices?: Array<{ delta?: { content?: string }; message?: { content?: string } }>
                }
                const delta =
                  parsed.choices?.[0]?.delta?.content ?? parsed.choices?.[0]?.message?.content ?? ''
                if (delta) controller.enqueue(sseFrame({ delta }))
              } catch {
                // Partial JSON inside a frame - ignore; more bytes may follow
                // in a later frame for other providers.
              }
            } else if (!line.startsWith(':') && !line.startsWith('event:') && !line.startsWith('id:')) {
              // text/plain mode: every non-SSE line is raw token text.
              controller.enqueue(sseFrame({ delta: line }))
            }
          }
        }
      }

      const flushTail = () => {
        // Some providers end without a trailing blank line.
        const rest = buffer.trim()
        buffer = ''
        if (!rest || rest === 'data: [DONE]') return
        if (rest.startsWith('data:')) {
          try {
            const parsed = JSON.parse(rest.slice(5).trim()) as {
              choices?: Array<{ delta?: { content?: string } }>
            }
            const delta = parsed.choices?.[0]?.delta?.content ?? ''
            if (delta) controller.enqueue(sseFrame({ delta }))
          } catch {
            // Unparseable tail - drop it.
          }
        }
      }

      try {
        const reader = upstream.getReader()
        for (;;) {
          const { done, value } = await reader.read()
          if (done) break
          feed(decoder.decode(value, { stream: true }))
        }
        feed(decoder.decode())
        flushTail()
        finish()
      } catch {
        try {
          controller.enqueue(sseFrame({ error: 'interrupted' }))
          finish()
        } catch {
          // Controller already closed - nothing to do.
        }
      }
    },
  })
}

export async function POST(request: NextRequest) {
  if (!rateLimit(request, 'coach-ai', RATE_LIMIT)) {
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

  const { stream } = (body ?? {}) as { stream?: boolean }
  const parsedInput = sanitizeInput(body)
  if (!parsedInput) {
    return NextResponse.json({ ok: false, error: 'invalid payload' }, { status: 400 })
  }
  const { clean, summary } = parsedInput

  try {
    const zai = await ZAI.create()
    // The SDK takes the system persona as the leading 'assistant' message.
    const requestMessages = [
      { role: 'assistant', content: buildSystemPrompt(summary ?? {}) },
      ...clean.map((m) => ({ role: m.role, content: m.content })),
    ] as Array<{ role: 'assistant' | 'user'; content: string }>

    if (stream) {
      const upstream = (await zai.chat.completions.create({
        messages: requestMessages,
        stream: true,
        thinking: { type: 'disabled' },
      })) as unknown as ReadableStream<Uint8Array>
      return new NextResponse(upstreamToSse(upstream), {
        headers: {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache, no-transform',
          'X-Accel-Buffering': 'no',
        },
      })
    }

    // Legacy single-JSON mode (used by any client that does not opt in).
    const completion = await zai.chat.completions.create({
      messages: requestMessages,
      thinking: { type: 'disabled' },
    })

    const reply = completion.choices[0]?.message?.content?.trim()
    if (!reply) {
      return NextResponse.json(
        { ok: false, error: 'the coach had nothing to say' },
        { status: 503 }
      )
    }
    return NextResponse.json({ ok: true, reply })
  } catch {
    // Offline / rate-limited / provider error: the client shows the rule-based
    // fallback instead. Never a 500 crash page.
    return NextResponse.json(
      { ok: false, error: 'coach unavailable' },
      { status: 503 }
    )
  }
}
