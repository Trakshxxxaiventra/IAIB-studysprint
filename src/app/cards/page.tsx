'use client'

// Cards (Pro tier): spaced-repetition flashcards. Decks are subjects - the
// same subjects the sessions use - so a weak subject in the dashboard has a
// deck here waiting to fix it. The review flow implements SM-2 (lib/srs.ts):
// Again keeps the card in today's queue, Hard/Good/Easy schedule it further
// out with a real ease factor. Every rating logs to the review log (XP) and
// recomputes the due queue in the same tick.
//
// Two modes: Review (the queue) and Manage (create / edit / delete / search).
// Everything goes through the provider mutations - same validate -> store ->
// notify flow as sessions, so nothing here can desync the dashboard.

import { useEffect, useMemo, useState } from 'react'
import { useStudy } from '@/components/StudyProvider'
import type { CardFormErrors, CardFormValues, CardRating, Flashcard } from '@/lib/types'
import { CardsIcon, PencilIcon, TrashIcon, SparkleIcon } from '@/components/Icons'
import { DemoDataButton } from '@/components/EmptyState'
import { useToast } from '@/components/Toast'
import { colorForSubject } from '@/lib/subjects'
import { isMastered } from '@/lib/srs'
import { diffDays } from '@/lib/week'

const EMPTY_FORM: CardFormValues = { subject: '', front: '', back: '' }

const RATING_BUTTONS: { rating: CardRating; label: string; hint: string; classes: string }[] = [
  {
    rating: 'again',
    label: 'Again',
    hint: 'Forgot - stays due today',
    classes: 'bg-rose-600 hover:bg-rose-700 text-white',
  },
  {
    rating: 'hard',
    label: 'Hard',
    hint: 'Correct but shaky',
    classes: 'bg-amber-500 hover:bg-amber-600 text-white',
  },
  {
    rating: 'good',
    label: 'Good',
    hint: 'The normal success',
    classes: 'bg-indigo-600 hover:bg-indigo-700 text-white',
  },
  {
    rating: 'easy',
    label: 'Easy',
    hint: 'Trivial - schedule far out',
    classes: 'bg-emerald-600 hover:bg-emerald-700 text-white',
  },
]

function dueLabel(card: Flashcard, today: string): string {
  if (card.dueDate === today) return 'Due today'
  const days = diffDays(today, card.dueDate)
  if (days < 0) return `Overdue since ${card.dueDate.slice(5)}`
  return `In ${days} ${days === 1 ? 'day' : 'days'}`
}

export default function CardsPage() {
  const {
    hydrated,
    data,
    today,
    dueCards,
    flashcards,
    knownSubjects,
    addCard,
    updateCard,
    deleteCard,
    restoreCard,
    reviewCard,
  } = useStudy()
  const { showToast } = useToast()

  const totalDue = dueCards.length

  // Review state: the session is DERIVED, never auto-started in an effect.
  // While `session.queue` is empty and the session has not ended, the live
  // due queue IS the session (fresh visit / just switched tabs). Once the
  // first rating happens, the session owns an explicit id list: 'again'
  // pushes the id to the back, other ratings drop it. `ended` shows the
  // session summary once the explicit queue drains.
  const [session, setSession] = useState<{ queue: string[]; ended: boolean }>({
    queue: [],
    ended: false,
  })

  // Mode default is DERIVED from the hydrated due queue (review when cards
  // are waiting, manage otherwise) and the state only stores an explicit
  // override - so a first paint during hydration can never pin the wrong tab.
  // A session that just drained stays on Review so the summary is visible.
  const [modeOverride, setModeOverride] = useState<'review' | 'manage' | 'forge' | null>(null)
  const mode: 'review' | 'manage' | 'forge' =
    modeOverride ?? (session.ended || totalDue > 0 ? 'review' : 'manage')
  const [revealed, setRevealed] = useState(false)
  const [reviewedCount, setReviewedCount] = useState(0)
  const [againCount, setAgainCount] = useState(0)

  const sessionQueue = useMemo(
    () =>
      session.queue.length > 0 || session.ended
        ? session.queue
        : dueCards.map((c) => c.id),
    [session, dueCards]
  )

  // Manage state
  const [form, setForm] = useState<CardFormValues>(EMPTY_FORM)
  const [formErrors, setFormErrors] = useState<CardFormErrors>({})
  const [editingId, setEditingId] = useState<string | null>(null)
  const [confirmingDeleteId, setConfirmingDeleteId] = useState<string | null>(null)
  const [filterSubject, setFilterSubject] = useState('all')
  const [search, setSearch] = useState('')
  const [savedFlash, setSavedFlash] = useState<string | null>(null)

  const currentCard = useMemo(
    () => flashcards.find((c) => c.id === sessionQueue[0]) ?? null,
    [flashcards, sessionQueue]
  )
  const masteredCount = useMemo(() => flashcards.filter(isMastered).length, [flashcards])

  const decks = useMemo(() => {
    const map = new Map<string, { display: string; count: number; due: number }>()
    for (const c of flashcards) {
      const key = c.subject.trim().toLowerCase()
      const entry = map.get(key)
      if (entry) {
        entry.count += 1
        if (c.dueDate <= today) entry.due += 1
      } else {
        map.set(key, { display: c.subject.trim(), count: 1, due: c.dueDate <= today ? 1 : 0 })
      }
    }
    return [...map.values()].sort((a, b) => a.display.localeCompare(b.display))
  }, [flashcards, today])

  const filteredCards = useMemo(() => {
    const q = search.trim().toLowerCase()
    return flashcards
      .filter((c) => filterSubject === 'all' || c.subject.trim().toLowerCase() === filterSubject)
      .filter(
        (c) =>
          !q ||
          c.front.toLowerCase().includes(q) ||
          c.back.toLowerCase().includes(q) ||
          c.subject.toLowerCase().includes(q)
      )
      .sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.createdAt.localeCompare(b.createdAt))
  }, [flashcards, filterSubject, search])

  function submitCardForm() {
    if (editingId) {
      const result = updateCard(editingId, form)
      if (!result.ok) {
        setFormErrors(result.errors ?? {})
        return
      }
      setSavedFlash('Card updated.')
    } else {
      const result = addCard(form)
      if (!result.ok) {
        setFormErrors(result.errors ?? {})
        return
      }
      setSavedFlash('Card added to its deck - due today.')
    }
    setForm(EMPTY_FORM)
    setFormErrors({})
    setEditingId(null)
  }

  function startEdit(card: Flashcard) {
    setEditingId(card.id)
    setForm({ subject: card.subject, front: card.front, back: card.back })
    setFormErrors({})
    setConfirmingDeleteId(null)
    setSavedFlash(null)
  }

  function rate(rating: CardRating) {
    if (!currentCard) return
    reviewCard(currentCard.id, rating)
    setReviewedCount((n) => n + 1)
    if (rating === 'again') setAgainCount((n) => n + 1)
    setRevealed(false)
    const rest = sessionQueue.slice(1)
    const next = rating === 'again' ? [...rest, sessionQueue[0]] : rest
    setSession({ queue: next, ended: next.length === 0 })
  }

  function startReviewSession() {
    setSession({ queue: [], ended: false })
    setRevealed(false)
    setReviewedCount(0)
    setAgainCount(0)
  }

  // ---- AI Card Forge state (third tab) ----
  const [forgeSubject, setForgeSubject] = useState('')
  const [forgeTopic, setForgeTopic] = useState('')
  const [forgeCount, setForgeCount] = useState('6')
  const [forgeBusy, setForgeBusy] = useState(false)
  const [forgeError, setForgeError] = useState<string | null>(null)
  const [forgeDeck, setForgeDeck] = useState<{ front: string; back: string; keep: boolean }[]>([])
  const [forgeAdded, setForgeAdded] = useState<number | null>(null)

  // Deep link: /cards#forge opens the Forge tab (used by the command palette).
  // Deferred one tick so the mode switch is an async callback, not an effect
  // side effect (the lint rule forbids synchronous setState in effects).
  useEffect(() => {
    if (typeof window === 'undefined' || window.location.hash !== '#forge') return
    const timer = setTimeout(() => setModeOverride('forge'), 0)
    return () => clearTimeout(timer)
  }, [])

  // ---- keyboard review (Pro tier): Space reveals, 1-4 rate, Esc to decks ----
  useEffect(() => {
    if (!hydrated || mode !== 'review') return
    function onKeyDown(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return
      if (event.key === ' ') {
        if (currentCard && !revealed) {
          event.preventDefault()
          setRevealed(true)
        }
      } else if (revealed && currentCard && ['1', '2', '3', '4'].includes(event.key)) {
        event.preventDefault()
        rate(RATING_BUTTONS[Number(event.key) - 1].rating)
      } else if (event.key === 'Escape' && currentCard) {
        event.preventDefault()
        setModeOverride('manage')
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated, mode, currentCard, revealed, sessionQueue])

  async function runForge() {
    const deckName = forgeSubject.trim()
    const material = forgeTopic.trim()
    if (!deckName) {
      setForgeError('Please enter a deck name first.')
      return
    }
    if (!material) {
      setForgeError('Add a topic or paste some notes to forge from.')
      return
    }
    setForgeBusy(true)
    setForgeError(null)
    setForgeAdded(null)
    try {
      const response = await fetch('/api/cards/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ subject: deckName, topic: material, count: Number(forgeCount) }),
      })
      const body = (await response.json()) as {
        ok: boolean
        cards?: { front: string; back: string }[]
        error?: string
      }
      if (!response.ok || !body.ok || !body.cards || body.cards.length === 0) {
        throw new Error(body.error ?? 'The forge could not reach the AI service.')
      }
      setForgeDeck(body.cards.map((c) => ({ ...c, keep: true })))
      showToast({ message: `${body.cards.length} cards forged for ${deckName}.`, tone: 'success' })
    } catch (error) {
      setForgeError(
        error instanceof Error && error.message !== 'The forge could not reach the AI service.'
          ? error.message
          : 'The forge could not reach the AI service. Try again in a moment.'
      )
    } finally {
      setForgeBusy(false)
    }
  }

  function addForgedCards() {
    const deckName = forgeSubject.trim()
    if (!deckName || forgeDeck.length === 0) return
    let added = 0
    for (const card of forgeDeck) {
      if (!card.keep) continue
      if (addCard({ subject: deckName, front: card.front, back: card.back }).ok) added += 1
    }
    setForgeAdded(added)
    if (added > 0) {
      showToast({
        message: `${added} ${added === 1 ? 'card' : 'cards'} added to ${deckName} - due now.`,
        tone: 'success',
      })
      setForgeDeck([])
      setForgeTopic('')
    }
  }

  if (!hydrated) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <p className="text-sm text-slate-500">Loading your decks...</p>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <div className="hidden md:block">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Cards</h1>
        <p className="mt-1 text-sm text-slate-500">
          Spaced-repetition flashcards (the SM-2 algorithm behind Anki). Decks are subjects:
          whatever the dashboard calls your weakest subject has a deck here ready to fix it.
        </p>
      </div>

      {/* stat strip */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[
          { label: 'Due now', value: totalDue, tone: totalDue > 0 ? 'amber' : 'slate' },
          { label: 'Cards', value: flashcards.length, tone: 'slate' },
          { label: 'Mastered (3-week interval)', value: masteredCount, tone: 'emerald' },
          { label: 'Reviews logged', value: data.reviews.length, tone: 'slate' },
        ].map((stat) => (
          <div
            key={stat.label}
            className="rounded-xl bg-white p-3 text-center shadow-sm ring-1 ring-slate-200"
          >
            <p
              className={`text-2xl font-bold tabular-nums ${
                stat.tone === 'amber'
                  ? 'text-amber-600'
                  : stat.tone === 'emerald'
                    ? 'text-emerald-600'
                    : 'text-slate-900'
              }`}
            >
              {stat.value}
            </p>
            <p className="mt-0.5 text-xs text-slate-500">{stat.label}</p>
          </div>
        ))}
      </div>

      {/* mode switch */}
      <div className="flex w-fit rounded-lg bg-slate-100 p-1" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'review'}
          onClick={() => {
            setModeOverride('review')
            startReviewSession()
          }}
          className={`min-h-9 rounded-md px-4 text-sm font-medium transition-colors ${
            mode === 'review' ? 'bg-white text-indigo-600 shadow-sm' : 'text-slate-600'
          }`}
        >
          Review{totalDue > 0 ? ` (${totalDue})` : ''}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'manage'}
          onClick={() => setModeOverride('manage')}
          className={`min-h-9 rounded-md px-4 text-sm font-medium transition-colors ${
            mode === 'manage' ? 'bg-white text-indigo-600 shadow-sm' : 'text-slate-600'
          }`}
        >
          Manage ({flashcards.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'forge'}
          onClick={() => setModeOverride('forge')}
          className={`flex min-h-9 items-center gap-1.5 rounded-md px-4 text-sm font-medium transition-colors ${
            mode === 'forge' ? 'bg-white text-indigo-600 shadow-sm' : 'text-slate-600'
          }`}
        >
          <SparkleIcon className="h-3.5 w-3.5" />
          AI Forge
        </button>
      </div>

      {mode === 'review' ? (
        /* ---------------- review flow ---------------- */
        <section className="rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200 sm:p-6">
          {flashcards.length === 0 ? (
            <div className="flex flex-col items-center gap-3 py-10 text-center">
              <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
                <CardsIcon className="h-6 w-6" />
              </span>
              <p className="text-sm text-slate-500">
                No cards yet - create a deck in Manage, or load the demo decks to see the flow.
              </p>
              <DemoDataButton />
            </div>
          ) : session.ended && !currentCard ? (
            <div className="flex flex-col items-center gap-2 py-10 text-center">
              <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
                <SparkleIcon className="h-6 w-6" />
              </span>
              <p className="text-lg font-semibold text-slate-900">Review session done</p>
              <p className="text-sm text-slate-500">
                {reviewedCount} {reviewedCount === 1 ? 'rating' : 'ratings'} this session
                {againCount > 0 ? `, ${againCount} marked Again (they stay in today's queue)` : ''}.
                XP earned for every one of them.
              </p>
              <div className="mt-2 flex gap-2">
                <button
                  type="button"
                  onClick={startReviewSession}
                  disabled={dueCards.length === 0}
                  className="min-h-11 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  Review again ({dueCards.length})
                </button>
                <button
                  type="button"
                  onClick={() => setModeOverride('manage')}
                  className="min-h-11 rounded-lg bg-indigo-600 px-4 text-sm font-semibold text-white hover:bg-indigo-700"
                >
                  Back to decks
                </button>
              </div>
            </div>
          ) : !currentCard ? (
            <div className="flex flex-col items-center gap-2 py-10 text-center">
              <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
                <SparkleIcon className="h-6 w-6" />
              </span>
              <p className="text-lg font-semibold text-slate-900">All caught up!</p>
              <p className="text-sm text-slate-500">
                Nothing is due today. SM-2 will bring cards back exactly when you are about to
                forget them - new cards are due immediately after you create them.
              </p>
              <button
                type="button"
                onClick={() => setModeOverride('manage')}
                className="mt-2 min-h-11 rounded-lg bg-indigo-600 px-4 text-sm font-semibold text-white hover:bg-indigo-700"
              >
                Add new cards
              </button>
            </div>
          ) : (
            <div>
              {/* progress */}
              <div className="mb-4 flex items-center justify-between text-xs text-slate-500">
                <span>
                  {sessionQueue.length} {sessionQueue.length === 1 ? 'card' : 'cards'} left in this
                  session ({reviewedCount} rated)
                </span>
                <span>
                  {currentCard.subject} - {dueLabel(currentCard, today)}
                  {currentCard.lapses > 0 ? ` - ${currentCard.lapses} lapses` : ''}
                </span>
              </div>

              {/* the card */}
              <div
                className={`rounded-xl border-2 p-6 text-center transition-colors ${
                  revealed ? 'border-indigo-200 bg-indigo-50/40' : 'border-slate-200 bg-white'
                }`}
              >
                <p className="text-xl font-medium leading-relaxed text-slate-900">
                  {currentCard.front}
                </p>
                {revealed ? (
                  <p className="mt-4 border-t border-slate-200 pt-4 text-lg text-indigo-700">
                    {currentCard.back}
                  </p>
                ) : (
                  <button
                    type="button"
                    onClick={() => setRevealed(true)}
                    className="mt-6 min-h-11 rounded-lg bg-slate-900 px-6 text-sm font-semibold text-white hover:bg-slate-700"
                  >
                    Show answer
                    <span className="ml-2 rounded border border-white/25 px-1.5 py-0.5 text-[10px] font-normal opacity-80">
                      Space
                    </span>
                  </button>
                )}
              </div>

              {/* ratings */}
              {revealed && (
                <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {RATING_BUTTONS.map(({ rating, label, hint, classes }, index) => (
                    <button
                      key={rating}
                      type="button"
                      onClick={() => rate(rating)}
                      className={`flex min-h-11 flex-col items-center justify-center rounded-lg px-3 py-2 text-sm font-semibold transition-colors ${classes}`}
                    >
                      <span className="flex items-center gap-1.5">
                        {label}
                        <span className="rounded bg-black/15 px-1 text-[10px] font-normal">
                          {index + 1}
                        </span>
                      </span>
                      <span className="text-[10px] font-normal opacity-80">{hint}</span>
                    </button>
                  ))}
                </div>
              )}
              <p className="mt-3 text-center text-xs text-slate-500">
                How did you know it? The rating feeds the SM-2 scheduler - Again keeps it due
                today, Easy pushes it weeks out. Next due date: {dueLabel(currentCard, today)}.
                <span className="mt-1 block text-slate-400">
                  Shortcuts: <kbd className="rounded border border-slate-200 bg-slate-50 px-1">Space</kbd> reveal ·{' '}
                  <kbd className="rounded border border-slate-200 bg-slate-50 px-1">1-4</kbd> rate ·{' '}
                  <kbd className="rounded border border-slate-200 bg-slate-50 px-1">Esc</kbd> decks
                </span>
              </p>
            </div>
          )}
        </section>
      ) : mode === 'forge' ? (
        /* ---------------- AI Card Forge ---------------- */
        <section id="forge" className="rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200 sm:p-6">
          <div className="mb-3 flex items-center gap-2">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-violet-50 text-violet-600">
              <SparkleIcon className="h-5 w-5" />
            </span>
            <div>
              <h3 className="text-sm font-semibold text-slate-900">AI Card Forge</h3>
              <p className="text-xs text-slate-500">
                Paste a topic or your notes - GLM drafts the flashcards, you approve them.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {/* the request */}
            <div>
              <label htmlFor="forge-subject" className="mb-1 block text-sm font-medium text-slate-700">
                Deck (subject)
              </label>
              <input
                id="forge-subject"
                type="text"
                list="forge-subjects"
                value={forgeSubject}
                onChange={(e) => {
                  setForgeSubject(e.target.value)
                  setForgeError(null)
                }}
                placeholder="e.g. Biology"
                className={`min-h-11 w-full rounded-lg border px-3 text-base text-slate-900 ${
                  forgeError ? 'border-rose-400 bg-rose-50' : 'border-slate-300 bg-white'
                }`}
              />
              <datalist id="forge-subjects">
                {knownSubjects.map((s) => (
                  <option key={s} value={s} />
                ))}
              </datalist>

              <label htmlFor="forge-topic" className="mb-1 mt-3 block text-sm font-medium text-slate-700">
                Topic or notes
              </label>
              <textarea
                id="forge-topic"
                value={forgeTopic}
                onChange={(e) => {
                  setForgeTopic(e.target.value)
                  setForgeError(null)
                }}
                rows={5}
                maxLength={4000}
                placeholder={'e.g. Cell organelles and their functions, or paste your class notes here.'}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-base text-slate-900"
              />
              <p className="mt-1 text-xs text-slate-400">Up to 4,000 characters of material.</p>

              <div className="mt-3 flex flex-wrap items-end gap-2">
                <div>
                  <label htmlFor="forge-count" className="mb-1 block text-sm font-medium text-slate-700">
                    How many
                  </label>
                  <select
                    id="forge-count"
                    value={forgeCount}
                    onChange={(e) => setForgeCount(e.target.value)}
                    className="min-h-11 rounded-lg border border-slate-300 bg-white px-3 text-base text-slate-900"
                  >
                    {['3', '6', '10', '15'].map((n) => (
                      <option key={n} value={n}>
                        {n} cards
                      </option>
                    ))}
                  </select>
                </div>
                <button
                  type="button"
                  onClick={() => void runForge()}
                  disabled={forgeBusy}
                  className="min-h-11 rounded-lg bg-violet-600 px-5 text-sm font-semibold text-white transition-colors hover:bg-violet-700 disabled:opacity-60"
                >
                  {forgeBusy ? 'Forging...' : 'Generate cards'}
                </button>
              </div>
              {forgeError && (
                <p className="mt-2 text-sm text-rose-600" role="alert">
                  {forgeError}
                </p>
              )}
              {forgeAdded !== null && (
                <p className="mt-2 text-sm font-medium text-emerald-600" role="status">
                  {forgeAdded} {forgeAdded === 1 ? 'card was' : 'cards were'} added - they are due
                  now, switch to Review.
                </p>
              )}
              <p className="mt-3 text-xs leading-relaxed text-slate-500">
                Honest disclosure: cards below are drafted by a language model (GLM) from your
                material - skim them before you drill them. Nothing is saved until you press
                {' '}“Add to deck”.
              </p>
            </div>

            {/* the preview */}
            <div>
              {forgeDeck.length === 0 ? (
                <div className="flex h-full min-h-48 flex-col items-center justify-center rounded-lg bg-slate-50 p-4 text-center">
                  <SparkleIcon className="h-6 w-6 text-slate-300" />
                  <p className="mt-2 text-sm text-slate-500">
                    Forged cards appear here for review before anything is saved.
                  </p>
                </div>
              ) : (
                <>
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-semibold text-slate-900">
                      Draft ({forgeDeck.filter((c) => c.keep).length} of {forgeDeck.length} kept)
                    </p>
                    <button
                      type="button"
                      onClick={() => setForgeDeck([])}
                      className="text-xs font-medium text-slate-500 hover:text-slate-900"
                    >
                      Discard draft
                    </button>
                  </div>
                  <ul className="mt-2 max-h-96 space-y-2 overflow-y-auto pr-1">
                    {forgeDeck.map((card, index) => (
                      <li
                        key={`${index}-${card.front.slice(0, 20)}`}
                        className={`rounded-lg border p-3 ${
                          card.keep ? 'border-violet-200 bg-violet-50/40' : 'border-slate-200 bg-white opacity-60'
                        }`}
                      >
                        <label className="flex cursor-pointer items-start gap-2">
                          <input
                            type="checkbox"
                            checked={card.keep}
                            onChange={(e) =>
                              setForgeDeck((deck) =>
                                deck.map((c, i) => (i === index ? { ...c, keep: e.target.checked } : c))
                              )
                            }
                            className="mt-1 h-4 w-4 shrink-0 accent-violet-600"
                          />
                          <span className="min-w-0">
                            <span className="block text-sm font-medium text-slate-900">
                              {card.front}
                            </span>
                            <span className="mt-0.5 block text-sm text-slate-500">{card.back}</span>
                          </span>
                        </label>
                      </li>
                    ))}
                  </ul>
                  <button
                    type="button"
                    onClick={addForgedCards}
                    disabled={forgeDeck.every((c) => !c.keep)}
                    className="mt-3 min-h-11 w-full rounded-lg bg-indigo-600 px-4 text-sm font-semibold text-white transition-colors hover:bg-indigo-700 disabled:opacity-50"
                  >
                    Add {forgeDeck.filter((c) => c.keep).length} to deck (due now)
                  </button>
                </>
              )}
            </div>
          </div>
        </section>
      ) : (
        /* ---------------- manage mode ---------------- */
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {/* add / edit form */}
          <section className="rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200 sm:p-5">
            <div className="mb-3 flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
                <CardsIcon className="h-5 w-5" />
              </span>
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  {editingId ? 'Edit card' : 'Add a card'}
                </h3>
                <p className="text-xs text-slate-500">
                  New cards are due immediately - review them right away.
                </p>
              </div>
            </div>

            <label htmlFor="card-subject" className="mb-1 block text-sm font-medium text-slate-700">
              Deck (subject)
            </label>
            <input
              id="card-subject"
              type="text"
              list="card-subjects"
              value={form.subject}
              onChange={(e) => {
                setForm((f) => ({ ...f, subject: e.target.value }))
                setFormErrors((er) => ({ ...er, subject: undefined }))
              }}
              placeholder="e.g. Science"
              className={`min-h-11 w-full rounded-lg border px-3 text-base text-slate-900 ${
                formErrors.subject ? 'border-rose-400 bg-rose-50' : 'border-slate-300 bg-white'
              }`}
            />
            <datalist id="card-subjects">
              {knownSubjects.map((s) => (
                <option key={s} value={s} />
              ))}
            </datalist>
            {formErrors.subject && (
              <p className="mt-1 text-sm text-rose-600">{formErrors.subject}</p>
            )}

            <label htmlFor="card-front" className="mb-1 mt-3 block text-sm font-medium text-slate-700">
              Front (question)
            </label>
            <textarea
              id="card-front"
              value={form.front}
              onChange={(e) => {
                setForm((f) => ({ ...f, front: e.target.value }))
                setFormErrors((er) => ({ ...er, front: undefined }))
              }}
              rows={2}
              placeholder="What is H2O commonly called?"
              className={`w-full rounded-lg border px-3 py-2 text-base text-slate-900 ${
                formErrors.front ? 'border-rose-400 bg-rose-50' : 'border-slate-300 bg-white'
              }`}
            />
            {formErrors.front && <p className="mt-1 text-sm text-rose-600">{formErrors.front}</p>}

            <label htmlFor="card-back" className="mb-1 mt-3 block text-sm font-medium text-slate-700">
              Back (answer)
            </label>
            <textarea
              id="card-back"
              value={form.back}
              onChange={(e) => {
                setForm((f) => ({ ...f, back: e.target.value }))
                setFormErrors((er) => ({ ...er, back: undefined }))
              }}
              rows={2}
              placeholder="Water"
              className={`w-full rounded-lg border px-3 py-2 text-base text-slate-900 ${
                formErrors.back ? 'border-rose-400 bg-rose-50' : 'border-slate-300 bg-white'
              }`}
            />
            {formErrors.back && <p className="mt-1 text-sm text-rose-600">{formErrors.back}</p>}

            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={submitCardForm}
                className="min-h-11 rounded-lg bg-indigo-600 px-4 text-sm font-semibold text-white hover:bg-indigo-700"
              >
                {editingId ? 'Save changes' : 'Add card'}
              </button>
              {editingId && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingId(null)
                    setForm(EMPTY_FORM)
                    setFormErrors({})
                  }}
                  className="min-h-11 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel edit
                </button>
              )}
            </div>
            {savedFlash && (
              <p className="mt-2 text-sm font-medium text-emerald-600" role="status">
                {savedFlash}
              </p>
            )}
          </section>

          {/* deck list */}
          <section className="rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200 sm:p-5">
            <h3 className="text-sm font-semibold text-slate-900">
              Your decks ({flashcards.length} {flashcards.length === 1 ? 'card' : 'cards'})
            </h3>
            {decks.length > 0 && (
              <ul className="mt-2 flex flex-wrap gap-1.5">
                {decks.map((d) => (
                  <li
                    key={d.display}
                    className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-3 py-1 text-xs font-medium text-indigo-700"
                  >
                    <span
                      aria-hidden="true"
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: colorForSubject(d.display, data.subjects) }}
                    />
                    {d.display}: {d.count} {d.due > 0 ? `(${d.due} due)` : ''}
                  </li>
                ))}
              </ul>
            )}

            <div className="mt-3 flex flex-wrap gap-2">
              <select
                value={filterSubject}
                onChange={(e) => setFilterSubject(e.target.value)}
                aria-label="Filter by deck"
                className="min-h-11 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900"
              >
                <option value="all">All decks</option>
                {decks.map((d) => (
                  <option key={d.display} value={d.display.toLowerCase()}>
                    {d.display}
                  </option>
                ))}
              </select>
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search cards..."
                aria-label="Search cards"
                className="min-h-11 flex-1 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900"
              />
            </div>

            {filteredCards.length === 0 ? (
              <p className="mt-4 rounded-lg bg-slate-50 p-4 text-center text-sm text-slate-500">
                {flashcards.length === 0
                  ? 'No cards yet - add your first card on the left, or load the demo data.'
                  : 'No cards match your filters.'}
              </p>
            ) : (
              <ul className="mt-3 space-y-2">
                {filteredCards.map((card) => (
                  <li
                    key={card.id}
                    className="rounded-lg border border-slate-200 bg-white p-3 shadow-sm"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-semibold uppercase tracking-wide text-indigo-600">
                          {card.subject}
                        </p>
                        <p className="mt-0.5 text-sm font-medium text-slate-900">{card.front}</p>
                        <p className="mt-0.5 text-sm text-slate-500">{card.back}</p>
                        <p className="mt-1 text-xs text-slate-400">
                          {dueLabel(card, today)} - interval {card.intervalDays}d - ease{' '}
                          {card.ease.toFixed(2)} - {card.reps} reps
                          {isMastered(card) ? ' - mastered' : ''}
                        </p>
                      </div>
                      <div className="flex shrink-0 gap-1">
                        <button
                          type="button"
                          onClick={() => startEdit(card)}
                          aria-label={`Edit card: ${card.front}`}
                          className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-50 hover:text-slate-900"
                        >
                          <PencilIcon className="h-4 w-4" />
                        </button>
                        {confirmingDeleteId === card.id ? (
                          <button
                            type="button"
                            onClick={() => {
                              const removed = card
                              deleteCard(card.id)
                              setConfirmingDeleteId(null)
                              showToast({
                                message: `Deleted "${removed.front.slice(0, 40)}${removed.front.length > 40 ? '…' : ''}"`,
                                tone: 'info',
                                action: { label: 'Undo', run: () => restoreCard(removed) },
                              })
                            }}
                            className="min-h-9 rounded-lg bg-rose-600 px-2 text-xs font-semibold text-white hover:bg-rose-700"
                          >
                            Delete?
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmingDeleteId(card.id)}
                            aria-label={`Delete card: ${card.front}`}
                            className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-500 hover:bg-rose-50 hover:text-rose-600"
                          >
                            <TrashIcon className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </div>
  )
}
