'use client'

// Coach (Pro tier): the LLM study coach chat. The dashboard keeps its instant
// rule-based quick tips; this tab is a real conversation with GLM that always
// knows the student's live signals (weakest subject, neglected subjects, hours
// short, exam countdown, streak, level, due cards), because the client sends
// the app's own computed summary with every request.
//
// Failure behavior is the honest part: if the network or the model is down,
// the rule table from lib/coach.ts runs LOCALLY (it is pure TypeScript) and the
// conversation continues with rule-based answers - labeled as such. The coach
// is additive; the app works fully without it.
//
// The chat thread lives in a tiny external store over localStorage (the same
// idiom as the study data itself): the server prerender sees an empty chat,
// the client hydrates the real one, and every message writes through. Chats
// are deliberately NOT part of the study snapshot - a chat is disposable,
// study data is not.

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type { ReactNode } from 'react'
import { useStudy } from '@/components/StudyProvider'
import { coachSuggestions, type CoachSummary } from '@/lib/coach'
import { ChatIcon, SparkleIcon, ClipboardIcon } from '@/components/Icons'
import { useToast } from '@/components/Toast'
import {
  clearPlan,
  loadPlan,
  planPercent,
  savePlan,
  togglePlanTask,
  type StudyPlan,
} from '@/lib/plan'

const CHAT_KEY = 'studysprint.coach'
const MAX_STORED = 60

interface ChatMessage {
  role: 'user' | 'assistant'
  content: string
  /** 'ai' = the LLM answered, 'rules' = offline rule-based fallback. */
  source?: 'ai' | 'rules'
}

// ---- the chat external store: one localStorage key, explicit notifications ----

let chatCache: ChatMessage[] | null = null
const chatListeners = new Set<() => void>()

function loadChatFromStorage(): ChatMessage[] {
  try {
    const raw = window.localStorage.getItem(CHAT_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed.slice(-MAX_STORED) : []
  } catch {
    return []
  }
}

// Prerender sees a stable empty thread (same array reference every call -
// useSyncExternalStore requires a cached server snapshot).
const EMPTY_CHAT: ChatMessage[] = []

function getChatSnapshot(): ChatMessage[] {
  if (chatCache === null) chatCache = loadChatFromStorage()
  return chatCache
}

function getServerChatSnapshot(): ChatMessage[] {
  return EMPTY_CHAT
}

function subscribeChat(callback: () => void): () => void {
  chatListeners.add(callback)
  return () => chatListeners.delete(callback)
}

function notifyChat(): void {
  for (const listener of chatListeners) listener()
}

function setChat(next: ChatMessage[]): void {
  chatCache = next
  try {
    window.localStorage.setItem(CHAT_KEY, JSON.stringify(next.slice(-MAX_STORED)))
  } catch {
    // Chat persistence is best-effort only.
  }
  notifyChat()
}

// Settings' "Clear all data" removes the chat key from localStorage; this
// module-level listener resets the in-memory cache too, so a cleared thread
// never reappears after client-side navigation. (Registered once per tab.)
if (typeof window !== 'undefined') {
  window.addEventListener('studysprint:cleared', () => {
    try {
      window.localStorage.removeItem(CHAT_KEY)
    } catch {
      // Best-effort.
    }
    chatCache = EMPTY_CHAT
    notifyChat()
  })
}

/** Markdown-lite for coach replies: bullet lines become lists, **bold** works. */
function renderInline(text: string, keyPrefix: string): ReactNode[] {
  const parts = text.split(/\*\*(.+?)\*\*/g)
  return parts.map((part, i) =>
    i % 2 === 1 ? <strong key={`${keyPrefix}-b${i}`}>{part}</strong> : <span key={`${keyPrefix}-t${i}`}>{part}</span>
  )
}

function renderMarkdownLite(text: string): ReactNode {
  const blocks: ReactNode[] = []
  const lines = text.split('\n')
  let bullets: string[] = []
  let key = 0
  const flushBullets = () => {
    if (bullets.length === 0) return
    blocks.push(
      <ul key={`ul-${key++}`} className="my-1 list-disc space-y-0.5 pl-4">
        {bullets.map((b, i) => (
          <li key={i}>{renderInline(b, `li-${key}-${i}`)}</li>
        ))}
      </ul>
    )
    bullets = []
  }
  for (const raw of lines) {
    const line = raw.trim()
    if (!line) {
      flushBullets()
      continue
    }
    if (/^[-*•]\s+/.test(line)) {
      bullets.push(line.replace(/^[-*•]\s+/, ''))
      continue
    }
    flushBullets()
    blocks.push(
      <p key={`p-${key++}`} className="my-0.5">
        {renderInline(line, `p-${key}`)}
      </p>
    )
  }
  flushBullets()
  return blocks
}

const QUICK_PROMPTS = [
  'What should I study tonight?',
  'Build me a revision plan for the week',
  'Which subject am I neglecting?',
  'How do I stay consistent?',
]

export default function CoachPage() {
  const { hydrated, dashboard, levelInfo, dueCards, data, today } = useStudy()
  const { showToast } = useToast()
  const messages = useSyncExternalStore(subscribeChat, getChatSnapshot, getServerChatSnapshot)
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  /** Live token stream of the assistant reply while it is being generated. */
  const [streaming, setStreaming] = useState<string | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  const listRef = useRef<HTMLDivElement | null>(null)

  // ---- the AI study plan (persisted under its own localStorage key) ----
  const [plan, setPlan] = useState<StudyPlan | null>(null)
  const [planLength, setPlanLength] = useState('7')
  const [planBusy, setPlanBusy] = useState(false)
  const [planError, setPlanError] = useState<string | null>(null)
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null)

  useEffect(() => {
    // Deferred one tick: an async callback, not a synchronous effect write.
    const timer = setTimeout(() => setPlan(loadPlan()), 0)
    return () => clearTimeout(timer)
  }, [])

  // Keep the newest message in view on tall threads (no state, so the
  // set-state-in-effect rule does not apply). Also track the live stream so
  // the thread follows the reply as tokens arrive.
  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' })
  }, [messages, busy, streaming])

  const summary: CoachSummary = useMemo(
    () => ({
      weakestSubject: dashboard.weakestSubject,
      neglectList: dashboard.neglectList,
      remainingMinutes: dashboard.remainingMinutes,
      goalReached: dashboard.goalReached,
      daysToExam: dashboard.daysToExam,
      goalHours: dashboard.goalHours,
      // Pro signals ride along in the same summary shape.
      streakDays: dashboard.streakDays,
      level: levelInfo.level,
      levelName: levelInfo.name,
      dueCards: dueCards.length,
      totalCards: data.flashcards.length,
      totalReviews: data.reviews.length,
    }),
    [dashboard, levelInfo, dueCards, data.flashcards, data.reviews]
  )

  async function send(text: string, baseMessages?: ChatMessage[]) {
    const content = text.trim()
    if (!content || busy) return
    const history = [...(baseMessages ?? messages), { role: 'user' as const, content }]
    setChat(history)
    setInput('')
    setBusy(true)
    setStreaming(null)
    const controller = new AbortController()
    abortRef.current = controller
    let acc = ''
    try {
      const response = await fetch('/api/coach/ai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: history.slice(-20), summary, stream: true }),
        signal: controller.signal,
      })
      if (!response.ok) throw new Error('coach unavailable')
      const contentType = response.headers.get('content-type') ?? ''

      if (contentType.includes('text/event-stream') && response.body) {
        // Streaming mode: tokens appear as they are generated.
        const reader = response.body.getReader()
        const decoder = new TextDecoder()
        let buffer = ''
        let sawError = false
        let done = false
        while (!done) {
          const chunk = await reader.read()
          if (chunk.done) break
          buffer += decoder.decode(chunk.value, { stream: true })
          let sep = buffer.indexOf('\n\n')
          while (sep !== -1 && !done) {
            const frame = buffer.slice(0, sep)
            buffer = buffer.slice(sep + 2)
            sep = buffer.indexOf('\n\n')
            for (const rawLine of frame.split('\n')) {
              const line = rawLine.trim()
              if (!line.startsWith('data:')) continue
              const payload = line.slice(5).trim()
              if (payload === '[DONE]') {
                done = true
                break
              }
              try {
                const event = JSON.parse(payload) as { delta?: string; error?: string }
                if (event.error) {
                  sawError = true
                  continue
                }
                if (typeof event.delta === 'string' && event.delta.length > 0) {
                  acc += event.delta
                  setStreaming(acc)
                }
              } catch {
                // Ignore malformed frames - the stream may be chunked oddly.
              }
            }
          }
        }
        if (!acc) throw new Error(sawError ? 'stream interrupted' : 'coach unavailable')
      } else {
        // Legacy JSON mode (the server did not stream for us).
        const body = (await response.json()) as { ok: boolean; reply?: string }
        if (!body.ok || !body.reply) throw new Error('coach unavailable')
        acc = body.reply
      }
      setChat([...history, { role: 'assistant', content: acc, source: 'ai' }])
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        // The student pressed Stop: keep whatever streamed in, silently.
        if (acc) {
          setChat([...history, { role: 'assistant', content: acc, source: 'ai' }])
        }
        return
      }
      // Offline / provider down: answer from the local rule table instead.
      const tips = coachSuggestions(summary)
      const fallback =
        tips.length > 0
          ? `I can't reach the AI service right now, but here are your rule-based tips:\n\n${tips
              .map((t) => `- ${t.text}`)
              .join('\n')}`
          : 'The AI service is unreachable and there is not enough data for rule-based tips yet - log a few sessions and try again.'
      setChat([...history, { role: 'assistant', content: fallback, source: 'rules' }])
    } finally {
      setStreaming(null)
      setBusy(false)
      if (abortRef.current === controller) abortRef.current = null
    }
  }

  /** Stop a streaming reply and keep what already arrived. */
  function stopGenerating() {
    abortRef.current?.abort()
  }

  /** Resend the last user question: drop the old reply, ask again. */
  function regenerate() {
    if (busy || messages.length === 0) return
    let lastUserIndex = -1
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].role === 'user') {
        lastUserIndex = i
        break
      }
    }
    if (lastUserIndex === -1) return
    const question = messages[lastUserIndex].content
    void send(question, messages.slice(0, lastUserIndex))
  }

  async function copyMessage(content: string, index: number) {
    try {
      await navigator.clipboard.writeText(content)
      setCopiedIndex(index)
      setTimeout(() => setCopiedIndex(null), 1500)
    } catch {
      showToast({ message: 'Copy is not available in this browser.', tone: 'error' })
    }
  }

  async function generatePlan() {
    if (planBusy) return
    setPlanBusy(true)
    setPlanError(null)
    try {
      const response = await fetch('/api/coach/plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          summary,
          subjects: dashboard.perSubject.map((s) => ({
            subject: s.subject,
            minutes: s.minutes,
            averageConfidence: s.averageConfidence,
          })),
          planDays: Number(planLength),
          todayISO: today,
          goalHours: dashboard.goalHours,
          examDate: data.settings.examDate,
        }),
      })
      const body = (await response.json()) as {
        ok: boolean
        plan?: StudyPlan
        error?: string
      }
      if (!response.ok || !body.ok || !body.plan) {
        throw new Error(body.error ?? 'The planner could not reach the AI service.')
      }
      setPlan(body.plan)
      savePlan(body.plan)
      showToast({ message: `Plan ready: ${body.plan.days.length} days.`, tone: 'success' })
    } catch (error) {
      setPlanError(
        error instanceof Error && error.message !== 'The planner could not reach the AI service.'
          ? error.message
          : 'The planner could not reach the AI service. Try again in a moment.'
      )
    } finally {
      setPlanBusy(false)
    }
  }

  function clearChat() {
    try {
      window.localStorage.removeItem(CHAT_KEY)
    } catch {
      // Best-effort.
    }
    setChat([])
  }

  if (!hydrated) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <p className="text-sm text-slate-500">Waking up the coach...</p>
      </div>
    )
  }

  const empty = messages.length === 0

  return (
    <div className="space-y-4">
      <div className="hidden md:block">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Coach</h1>
        <p className="mt-1 text-sm text-slate-500">
          A real AI study coach (GLM) that reads your live dashboard - weakest subject,
          neglected subjects, exam countdown, streak - and answers about YOUR week.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {/* the chat */}
        <section className="flex flex-col rounded-xl bg-white shadow-sm ring-1 ring-slate-200 lg:col-span-2">
          <div className="flex items-center justify-between border-b border-slate-200 p-4">
            <div className="flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
                <ChatIcon className="h-5 w-5" />
              </span>
              <div>
                <h2 className="text-sm font-semibold text-slate-900">StudySprint Coach</h2>
                <p className="text-xs text-slate-500">
                  Powered by GLM - grounded in your dashboard signals
                </p>
              </div>
            </div>
            {!empty && (
              <button
                type="button"
                onClick={clearChat}
                className="min-h-9 rounded-lg border border-slate-200 px-3 text-xs font-medium text-slate-500 hover:bg-slate-50 hover:text-slate-900"
              >
                Clear chat
              </button>
            )}
          </div>

          <div
            ref={listRef}
            className="flex-1 space-y-3 overflow-y-auto p-4"
            style={{ minHeight: '320px', maxHeight: '60vh' }}
          >
            {empty && (
              <div className="flex flex-col items-center gap-3 py-8 text-center">
                <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
                  <SparkleIcon className="h-6 w-6" />
                </span>
                <p className="text-sm text-slate-500">
                  Ask anything about your studying. The coach knows your weakest subject is{' '}
                  <span className="font-semibold text-slate-700">
                    {dashboard.weakestSubject ? dashboard.weakestSubject.subject : 'not measured yet'}
                  </span>
                  , you are{' '}
                  <span className="font-semibold text-slate-700">
                    {dashboard.goalReached ? 'on target this week' : 'short of this week\u2019s target'}
                  </span>
                  , and{' '}
                  <span className="font-semibold text-slate-700">
                    {dueCards.length === 0
                      ? 'no cards are due'
                      : `${dueCards.length} ${dueCards.length === 1 ? 'card is' : 'cards are'} due`}
                  </span>
                  .
                </p>
              </div>
            )}

            {messages.map((m, i) => (
              <div
                key={i}
                className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                    m.role === 'user'
                      ? 'bg-indigo-600 text-white'
                      : 'bg-slate-100 text-slate-800'
                  }`}
                >
                  {m.role === 'assistant' ? renderMarkdownLite(m.content) : m.content}
                  {m.role === 'assistant' && m.source === 'rules' && (
                    <p className="mt-2 text-[10px] font-medium uppercase tracking-wide text-slate-400">
                      rule-based fallback (offline)
                    </p>
                  )}
                </div>
                {m.role === 'assistant' && (
                  <div className="flex flex-col gap-1 self-start pt-1">
                    <button
                      type="button"
                      onClick={() => void copyMessage(m.content, i)}
                      aria-label="Copy this reply"
                      title={copiedIndex === i ? 'Copied!' : 'Copy reply'}
                      className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
                    >
                      <ClipboardIcon className="h-3.5 w-3.5" />
                    </button>
                    {i === messages.length - 1 && !busy && (
                      <button
                        type="button"
                        onClick={regenerate}
                        aria-label="Regenerate this reply"
                        title="Ask again"
                        className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
                      >
                        <SparkleIcon className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                )}
              </div>
            ))}

            {busy && (
              <div className="flex items-start justify-start gap-1.5">
                <div className="max-w-[85%] rounded-2xl bg-slate-100 px-4 py-2.5 text-sm leading-relaxed text-slate-800">
                  {streaming ? (
                    <>
                      {renderMarkdownLite(streaming)}
                      <span
                        aria-hidden="true"
                        className="ml-0.5 inline-block h-3.5 w-1.5 animate-pulse rounded-sm bg-slate-400 align-middle"
                      />
                    </>
                  ) : (
                    <span className="text-slate-500">Coach is thinking...</span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={stopGenerating}
                  aria-label="Stop generating"
                  title="Stop generating"
                  className="flex h-7 shrink-0 items-center justify-center rounded-lg border border-slate-200 px-2 text-xs font-medium text-slate-500 transition-colors hover:bg-slate-50 hover:text-slate-900"
                >
                  Stop
                </button>
              </div>
            )}
          </div>

          <form
            className="border-t border-slate-200 p-3"
            onSubmit={(e) => {
              e.preventDefault()
              void send(input)
            }}
          >
            <div className="flex gap-2">
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Ask your coach..."
                aria-label="Message the coach"
                maxLength={2000}
                className="min-h-11 flex-1 rounded-lg border border-slate-300 bg-white px-3 text-base text-slate-900"
              />
              <button
                type="submit"
                disabled={busy || !input.trim()}
                className="min-h-11 rounded-lg bg-indigo-600 px-4 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                Send
              </button>
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {QUICK_PROMPTS.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => void send(p)}
                  disabled={busy}
                  className="rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1 text-xs font-medium text-indigo-700 transition-colors hover:bg-indigo-100 disabled:opacity-50"
                >
                  {p}
                </button>
              ))}
            </div>
          </form>
        </section>

        {/* what the coach sees */}
        <section className="space-y-3 rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200 sm:p-5">
          <h3 className="text-sm font-semibold text-slate-900">What the coach sees</h3>
          <p className="text-xs leading-relaxed text-slate-500">
            These live signals ship with every message, so the answers are about your data -
            never generic advice.
          </p>
          <dl className="space-y-2 text-sm">
            {[
              ['Weakest subject', dashboard.weakestSubject ? `${dashboard.weakestSubject.subject} (${dashboard.weakestSubject.confidence}/5)` : 'Not measured yet'],
              ['Neglected subjects', dashboard.neglectList.length > 0 ? dashboard.neglectList.map((n) => `${n.subject} (${n.days}d)`).join(', ') : 'None'],
              ['This week', dashboard.goalReached ? 'Target reached' : `${Math.round(dashboard.remainingMinutes / 6) / 10}h short of ${dashboard.goalHours}h`],
              ['Streak', `${dashboard.streakDays} ${dashboard.streakDays === 1 ? 'day' : 'days'}`],
              ['Level', `${levelInfo.level} - ${levelInfo.name}`],
              ['Cards due', `${dueCards.length} of ${data.flashcards.length}`],
              ['Exam', dashboard.daysToExam !== null ? `in ${dashboard.daysToExam} days` : 'No date set'],
            ].map(([k, v]) => (
              <div key={k} className="flex items-start justify-between gap-2 border-b border-slate-100 pb-1.5">
                <dt className="text-slate-500">{k}</dt>
                <dd className="text-right font-medium text-slate-800">{v}</dd>
              </div>
            ))}
          </dl>
          <p className="text-xs text-slate-400">
            The instant rule-based tips live on the Dashboard; this chat is the language-model
            tier. If the AI is unreachable, the chat answers with the local rule table instead.
          </p>
        </section>
      </div>

      {/* ---- the AI study plan: generated from the same signals, checkable ---- */}
      <section id="plan" className="rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200 sm:p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-violet-50 text-violet-600">
              <SparkleIcon className="h-5 w-5" />
            </span>
            <div>
              <h3 className="text-sm font-semibold text-slate-900">AI study plan</h3>
              <p className="text-xs text-slate-500">
                A day-by-day schedule from the same live signals - tick tasks off as you go.
              </p>
            </div>
          </div>
          {plan && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void generatePlan()}
                disabled={planBusy}
                className="min-h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50"
              >
                {planBusy ? 'Rebuilding...' : 'Rebuild'}
              </button>
              <button
                type="button"
                onClick={() => {
                  clearPlan()
                  setPlan(null)
                  setPlanError(null)
                }}
                className="min-h-9 rounded-lg border border-slate-200 px-3 text-xs font-medium text-slate-500 transition-colors hover:bg-slate-50 hover:text-slate-900"
              >
                Clear plan
              </button>
            </div>
          )}
        </div>

        {!plan ? (
          <div className="rounded-lg bg-slate-50 p-4">
            <div className="flex flex-wrap items-end gap-3">
              <div>
                <label htmlFor="plan-length" className="mb-1 block text-sm font-medium text-slate-700">
                  Plan length
                </label>
                <select
                  id="plan-length"
                  value={planLength}
                  onChange={(e) => setPlanLength(e.target.value)}
                  className="min-h-11 rounded-lg border border-slate-300 bg-white px-3 text-base text-slate-900"
                >
                  <option value="3">3 days</option>
                  <option value="5">5 days</option>
                  <option value="7">7 days</option>
                  <option value="14">14 days</option>
                  {dashboard.daysToExam !== null &&
                    dashboard.daysToExam >= 3 &&
                    dashboard.daysToExam <= 14 && (
                      <option value={String(dashboard.daysToExam)}>
                        Until the exam ({dashboard.daysToExam} days)
                      </option>
                    )}
                </select>
              </div>
              <button
                type="button"
                onClick={() => void generatePlan()}
                disabled={planBusy}
                className="min-h-11 rounded-lg bg-violet-600 px-5 text-sm font-semibold text-white transition-colors hover:bg-violet-700 disabled:opacity-60"
              >
                {planBusy ? 'Planning...' : 'Build my plan'}
              </button>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-slate-500">
              GLM reads your weakest and neglected subjects, this week&apos;s hours and the exam
              date, then drafts one focus and 2-4 concrete tasks per day. Generated by a language
              model - treat it like advice from a coach, not a contract.
            </p>
            {planError && (
              <p className="mt-2 text-sm text-rose-600" role="alert">
                {planError}
              </p>
            )}
          </div>
        ) : (
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-semibold text-slate-900">
                {plan.title}{' '}
                <span className="font-normal text-slate-500">
                  · built {new Date(plan.createdAt).toLocaleDateString()}
                </span>
              </p>
              <p className="text-xs font-medium text-slate-500 tabular-nums">
                {planPercent(plan)}% of tasks done
              </p>
            </div>
            <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100">
              <div
                className="h-full rounded-full bg-gradient-to-r from-violet-500 to-indigo-500 transition-[width] duration-500"
                style={{ width: `${planPercent(plan)}%` }}
              />
            </div>
            <ol className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
              {plan.days.map((day, dayIndex) => {
                const doneCount = day.tasks.filter((t) => t.done).length
                return (
                  <li key={day.label} className="rounded-lg border border-slate-200 bg-white p-3">
                    <div className="flex items-baseline justify-between gap-2">
                      <p className="text-sm font-semibold text-slate-900">{day.label}</p>
                      <p className="text-[10px] font-medium text-slate-400 tabular-nums">
                        {doneCount}/{day.tasks.length} done
                      </p>
                    </div>
                    {day.focus && (
                      <p className="mt-0.5 text-xs font-medium text-indigo-600">{day.focus}</p>
                    )}
                    <ul className="mt-2 space-y-1.5">
                      {day.tasks.map((task, taskIndex) => (
                        <li key={taskIndex} className="flex items-start gap-2">
                          <input
                            type="checkbox"
                            checked={task.done}
                            onChange={() => {
                              const next = togglePlanTask(plan, dayIndex, taskIndex)
                              setPlan(next)
                              savePlan(next)
                            }}
                            aria-label={`Mark task done: ${task.text}`}
                            className="mt-0.5 h-4 w-4 shrink-0 accent-violet-600"
                          />
                          <span
                            className={`text-sm ${
                              task.done ? 'text-slate-400 line-through' : 'text-slate-700'
                            }`}
                          >
                            {task.text}
                            {task.minutes !== null && (
                              <span className="ml-1.5 text-xs text-slate-400">· {task.minutes}m</span>
                            )}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </li>
                )
              })}
            </ol>
            {planError && (
              <p className="mt-2 text-sm text-rose-600" role="alert">
                {planError}
              </p>
            )}
          </div>
        )}
      </section>
    </div>
  )
}
