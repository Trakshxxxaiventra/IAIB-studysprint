# StudySprint — Know where your study time goes

**Live app:** https://studysprint-h4h3.zai-ai.site (ZCode Sites; the AI coach chat falls back to the rule-based coach there — no SDK credentials on that host)
**Stack:** Next.js 16 (App Router, TypeScript) · Tailwind CSS (light + dark) · react-chartjs-2 · Prisma 7 + PostgreSQL (Neon) or built-in `node:sqlite` (portable hosts) · GLM (z-ai SDK, the AI coach) · ZCode Sites / Vercel

> **The task (official problem statement).** "Students often do not know where their study time goes, which subjects receive the least attention, or which subjects need more revision. Build a simple personal study tracker that turns daily study logs into clear feedback and helpful reminders." — *Build a browser-based study planner that helps students log study sessions, identify weaker or neglected subjects, and track progress towards a weekly study-hours goal.*

## What StudySprint does

A student logs a study session with four fields — **date, subject, minutes and a confidence rating (1–5)** — and StudySprint turns those logs into a live dashboard:

- **Total hours studied in the last 7 days** (a rolling window: today and the 6 days before it)
- **A horizontal bar chart of study time per subject** across that week
- **The weakest subject**, computed from the lowest recorded confidence
- **Progress towards a weekly study-hours goal**, e.g. "3 of 10 hours"

…plus **smart alerts** that react to the data the moment it changes, a composable filter bar over the full history, and an optional cloud layer (backup/restore by a 6-character code). **No login, no account — anyone with the link can use the app.**

On top of the six mandatory features, StudySprint now ships a **Pro tier** — the same single-tenant app, grown into a small study SaaS:

| Pro feature | Tab | What it does |
|---|---|---|
| **Focus timer** | Focus | A Pomodoro work block with a progress ring and presets (25/5, 50/10, 15/3). A finished block **logs itself** as a session through the same validated path as the form. Timestamp-anchored: it survives a refresh mid-block, and a block that finished in a closed tab still logs itself — dated to the moment it ended. Every 4th block earns a 15-minute long break. |
| **Flashcards with spaced repetition** | Cards | Decks are subjects. The review flow runs the classic **SM-2 algorithm** (the one behind Anki) with Again / Hard / Good / Easy ratings, ease factors, intervals and a due-today queue. Cards reach "mastered" at a 3-week interval. |
| **AI study coach** | Coach | A real **LLM chat (GLM)** grounded in the student's live dashboard signals — weakest subject, neglected subjects, hours short, exam countdown, streak, level, due cards — so answers are about YOUR week, never generic. If the AI is unreachable, the same **rule table** from the dashboard runs locally and the chat continues offline (labeled as such). |
| **Insights & analytics** | Insights | A GitHub-style consistency heatmap and minutes trend with a **range selector** (7/30/90 days or all time), **when you study** (sessions per hour of day), a weekly **confidence trend**, the all-time subject mix, lifetime stats, the **badge gallery**, **CSV export** and a **printable report**. |
| **Gamification** | everywhere | **XP** (1 per 5 minutes studied, 2 per card review), **10 named levels** (Freshman → Valedictorian) with a progress bar, and **17 earnable badges** (Early Bird, Night Owl, Marathoner, Goal Crusher, Deck Builder, It Sticks…). |
| **Dark theme** | everywhere | A scoped palette remap (one CSS block, zero component churn), persisted in the snapshot — so a backup code carries your theme — with no flash on reload. |
| **Cloud sync v2** | Settings | Backup codes now carry the **whole workspace**: sessions, flashcards, the review log, focus defaults and theme. Old v1 backups still restore (they normalize to v2 with empty card data). A local **sync manager** keeps your last 10 codes: copy to clipboard, re-back-up to an existing code, or remove entries. |
| **Exports** | Insights / Settings | CSV of all sessions, plus a full JSON snapshot — your data, your files, no server involved. |
| **AI Card Forge** | Cards | Paste a topic or raw class notes, pick 3–15 cards, and **GLM drafts atomic flashcards** into a reviewable draft — nothing saves until you approve each card; forged cards enter through the same validated `addCard` path and are due immediately. |
| **AI study plan** | Coach | One tap builds a **day-by-day plan** (3–14 days, or “until the exam”) from your weakest and neglected subjects — every day gets one focus and 2–4 concrete tasks you tick off; plan progress persists in this browser. |
| **Quick find** | everywhere | A **command palette (Ctrl/Cmd+K)**: jump to any tab, log a session, start a Focus block, open the Forge, toggle the theme, or search every session and card by text — keyboard-first, arrow keys + Enter. |
| **Keyboard-first review** | Cards / Focus | **Space** reveals, **1–4** rate (Again/Hard/Good/Easy), **Esc** exits the session; on Focus, Space starts/pauses and **S** skips the break. All shortcuts are printed in Settings. |
| **Undo everywhere** | History / Cards / Settings | Deleting a session, deleting a card, clearing all data or replacing with a restore each pop a toast with one-tap **Undo** — a real validated provider write, not a UI trick. |
| **Daily quests** | Dashboard | Three quests that reset at midnight — log 30 minutes, review 10 cards, finish 2 Focus blocks — derived live from your real data (timer-sourced sessions count as blocks). All three = a **perfect study day**. |
| **Focus+ and PWA** | Focus / everywhere | The timer gained a **completion chime**, a live countdown in the **tab title**, optional **desktop notifications** and **cross-tab sync**. The whole app is an **installable PWA** that works offline (network-first service worker, cached-shell fallback, install button in Settings). |
| **Insights+** | Insights | A **range selector** (7 / 30 / 90 days or all time) drives the heatmap and the daily trend, plus the full **badge gallery** with earned/locked states. |
| **Subject manager** | Settings | Every known subject gets a **custom color** (10-swatch palette, used by charts, decks and the calendar) and an **optional weekly goal in minutes** — goal chips, pacing and the syllabus tracker all read them. |
| **Syllabus tracker** | Syllabus | A **chapter checklist per subject**: add chapters, tick them off, watch a live progress ring — and a per-subject study-time bar so you see which chapters still need hours. |
| **Personal records** | Insights | Your all-time bests, computed live: longest streak, biggest day, longest session, most cards in a day, plus the exam countdown and due-card count in one strip. |
| **AI weekly review** | Insights | One tap and the coach writes a short review of **your actual week** — hours vs last week, best day, top and weakest subjects, goal pacing, streak — grounded in the same dashboard numbers (a live GLM call; the rule table writes it offline, clearly labeled). |
| **Daily reminder** | Settings / everywhere | The problem statement's "helpful reminders", for real: a desktop notification at your chosen hour whose body is built from your live numbers ("You're 4h 30m short of this week's goal — 30 minutes of Science tonight would close some of the gap."). Fires once a day while a StudySprint tab is open; needs notification permission. |
| **CSV import** | Settings | The exact inverse of the CSV export (plus a minimal 4-column header): paste or upload, preview every row with the same validation the form uses, see skipped rows with their exact rule messages, then one validated bulk commit. |

The demo dataset was extended to match: one tap now seeds seven sessions (byte-identical to the original — the dashboard numbers below still hold exactly), six flashcards across three decks (four due today), a review log — and lands at **exactly 99 XP: one short of Level 2**, so logging any session on stage levels you up. Log hours are deliberately varied (07:40, 16:10, 22:15…) so the Insights hour chart, the Early Bird and Night Owl badges all light up. The Wave 2 seed adds **subject colors with weekly goals** (Maths 5h, Science 4h) and a **starter syllabus checklist**, so the manager, tracker and per-subject pacing all have something to show.

![Focus timer](docs/screenshots/focus.png)
*Focus: a work block that logs itself — timestamp-anchored, survives refresh, every 4th block earns a long break.*

![Flashcards](docs/screenshots/cards.png)
*Cards: the SM-2 review flow — Again / Hard / Good / Easy schedule each card with a real ease factor.*

![AI coach chat](docs/screenshots/coach.png)
*Coach: a real LLM chat grounded in the live dashboard signals (the panel on the right is exactly what the model is told).*

![Insights](docs/screenshots/insights.png)
*Insights: the 15-week heatmap, 30-day trend, best-hours curve, confidence trend and all-time subject mix.*

### Who it helps

Any student who studies several subjects and can't answer "where did my study time actually go? Which subject am I falling behind on? What should I revise tonight?" StudySprint answers all three from the sessions the student logs, and reminds them when a subject has been neglected.

## Features (F1–F6)

All six mandatory features work on both laptop and phone (375 px), with data stored in the browser.

| # | Feature | How to test it |
|---|---------|---------------|
| **F1** | **Add an entry** — one form for date, subject, minutes, confidence with inline validation | Leave subject blank, type `0` / `-45` / `45.5` / `abc` minutes, pick a future date — each is rejected inline with an exact message; correct values survive a failed submit |
| **F2** | **Saved history** — all records newest first, saved in this browser | Add sessions, hard-refresh or restart the browser: everything is still there. An empty state appears for first-time visitors |
| **F3** | **Edit and delete** — the same form pre-fills for editing; delete confirms inline | Edit a session's minutes: the 7-day total, chart, progress bar and alerts move in the same tick |
| **F4** | **Filter or search** — subject dropdown + from/to dates + free-text search, composing | Filter History by subject and date range together; the search matches subject, date AND minutes (try `45`); "No records match your filters." has a one-click reset |
| **F5** | **Goal and dashboard** — set a weekly goal (1–168 h), see all four dashboard surfaces | Set the goal to 10 hours, load the demo data: the bar reads "3 of 10 hours" (30%) |
| **F6** | **Smart alerts** — at least two data-driven, date-based messages | Demo data shows "You haven't studied Science for 3 days. Time to revise it!" and "You're 7 hours short of this week's target."; log Science today and the first alert disappears instantly |

![Dashboard with demo data](docs/screenshots/dashboard.png)
*Dashboard on laptop: alerts first, then the level bar and due-cards nudge, the four required surfaces (7-day total, weakest subject, per-subject chart, goal progress), quick-add and the rule-based coach tips.*

![History with filters](docs/screenshots/history.png)
*History: newest first, inline delete confirm, subject + date-range + search filters that compose.*

![Dashboard on a 375 px phone](docs/screenshots/dashboard-mobile.png)
*The same dashboard on a 375 px phone: single column, fixed bottom tab bar, no horizontal scroll.*

**Extras (bonus tier, built after the mandatory list was safe):** a **rule-based quick-tip coach** on the dashboard (`/api/coach`), an **exam countdown** (set a date in Settings), a **study streak** badge, **cloud backup/restore by code** (`/api/sync`, Prisma + PostgreSQL), and the whole **Pro tier** described above: Focus timer, SM-2 flashcards, the LLM coach chat, Insights, XP/levels/badges and the dark theme. All are strictly additive — see below.

## Architecture: guest-first fullstack

This app runs in two modes, by design:

- **Guest mode (mandatory core).** The React UI reads and writes `localStorage` directly (one key, `studysprint.v1`). A single **recalculate engine** recomputes every derived number — 7-day total, per-subject minutes, weakest subject, goal progress, alerts, streak — from **all** records after every mutation, in the same tick. No derived value is ever stored. **The core makes zero network calls**: if the backend disappeared tomorrow, all six features (36/36 rubric marks) would still work. Turn on airplane mode with the app open and you can still add, edit and delete — the offline proof.
- **Cloud mode (optional, additive).** Only the Settings backup panel and the coach panel talk to the server: `POST /api/sync` stores a whole snapshot under a 6-character backup code, `GET /api/sync/[code]` fetches it, `GET /api/health` pings the database. **Snapshot sync is last-write-wins**: the newest backup for a code replaces the older one. A failed or rejected request never mutates local data.

Two deliberate rules worth knowing: the **dashboard always computes from all records** (the filtered History view never changes dashboard numbers), and **backup codes are capability tokens, not secrets** — anyone with a code can restore that snapshot (stated in the UI).

On the coach, the honest split is: the **dashboard quick tips are rule-based** (deterministic, offline, same rules on any machine — `lib/coach.ts`), while the **Coach tab is a real language model** (GLM via the z-ai SDK, server-side only). The chat ships the app's own computed signals with every request so the model answers about this student's actual data, never guesses — and if the model cannot be reached, the very same rule table runs **client-side** and the conversation continues, clearly labeled "rule-based fallback (offline)".

## Validation — one shared rule table

The same rules run in the browser form **and** inside `/api/sync` before anything touches the database (rejections never reach the DB). Errors appear inline next to the field and clear the moment the value is fixed — no `alert()` dialogs. The Pro tier extends the same table with three new rule groups — flashcard fields, Pomodoro lengths, snapshot v2 — without touching one session rule.

| Field | Rejected when | Exact message |
|-------|---------------|---------------|
| Subject | Empty / whitespace only | Please enter a subject. |
| Minutes | Not a whole number ≥ 1 (0, negatives, decimals, junk) | Minutes must be a positive whole number. |
| Date | Not a real calendar date (e.g. 31 February) | That date does not exist. |
| Date | In the future | Study sessions cannot be logged for a future date. |
| Confidence | Not one of 1–5 | Confidence must be a rating from 1 to 5. |
| Weekly goal | 0, negative, above 168 | Set a weekly goal between 1 and 168 hours. |
| Reminder time | Not a 24-hour HH:MM string | Pick a reminder time between 00:00 and 23:59. |
| CSV header | First line is neither of the two supported headers | That file does not match the export format. |
| Flashcard front / back | Empty or whitespace only | Please write the question side of the card. / …answer side… |
| Focus block | Not 1–120 whole minutes | Pick a focus block between 1 and 120 minutes. |
| Break | Not 1–60 whole minutes | Pick a break between 1 and 60 minutes. |

*"This week" is the last 7 days including today, computed in local time (never UTC — that off-by-one would silently corrupt the total, chart, progress and both alerts at once).*

## How we verified correctness

- **A hand-computed dataset** (the "Load demo data" button seeds it relative to today): seven fictional sessions and a 10-hour goal produce **exactly 3 hours in the last 7 days**, **Maths 105 / Science 45 / English 30 minutes**, **Science as the weakest subject (confidence 2)**, **3 of 10 hours (30%)**, and both alerts verbatim — verified by hand first, then by automated tests. The Pro additions (flashcards, reviews, varied log hours) change none of it: the session seeds are byte-identical.
- **Unit tests** (`npm test`, Node's built-in test runner — no extra dependencies): **177 tests** covering the rolling-week helper with boundary cases (today-6 inside / today-7 outside, month and leap-year rollovers), all ten validation cases, the recalculate engine against the hand-computed dataset, the exact alert copy, the weakest-subject tie-break rule, streak edge cases, backup-code alphabet (no 0/O/1/I), the coach rules — plus the Pro tier: **SM-2** (ease formula, interval ladder 1→6→interval×ease, again-resets, clamping, purity), **gamification** (XP arithmetic, the level ladder, the 99-XP demo moment, all 17 badges), **insights** (heatmap anchoring and buckets, daily/hourly/weekly series, subject share, CSV escaping) and the **timer** (pause/resume round-trips, the restore-after-close paths, long-break cycling) — and the schema-v3 wave: **subject profiles and syllabus topics** (colors, goal ranges, snapshot round-trips), the **weekly review** rule table (every branch: up/down/same/zero weeks, normalization and clamping), the **reminder engine** (the due-time matrix on fixed dates, one-per-day dedupe, every message branch) and the **CSV import** (a byte-safe export→import round-trip with commas, quotes and newlines inside subjects, the exact per-row rule messages, the 2000-row cap).
- **Acceptance rehearsed in a real browser** on laptop and at a 375 px phone viewport: every mutation updates the dashboard in the same tick; no horizontal scroll; the offline (airplane-mode) add/edit/delete proof passes.

## Tech stack and tools

Per the competition rules, the complete list of tools used to build StudySprint:

- **Next.js 16** (App Router, React 19, Turbopack) — framework
- **TypeScript** — language
- **Tailwind CSS** — styling (light theme + the dark palette remap)
- **react-chartjs-2 + Chart.js** — the dashboard and insights charts
- **SM-2 spaced repetition** — hand-rolled in `lib/srs.ts`, no SRS library
- **GLM via the z-ai-web-dev-sdk** — the /coach LLM chat (server-side only; the rule-based tips need no AI at all)
- **Prisma 7** (with the `@prisma/adapter-pg` driver adapter — in Prisma 7 the legacy `prisma-client-js` generator no longer exists, so the supported `prisma-client` generator is used; the data model is unchanged) — ORM for the optional backup layer
- **PostgreSQL — Neon** (free tier) when a database server exists; otherwise the SAME endpoints run on **`node:sqlite`** (a Node built-in, zero dependencies) with the file under `$DATA_DIR` — `src/lib/backup-store.ts` picks the backend from `DATABASE_URL` at first request, and hosts without a database never load Prisma at all
- **Vercel** (Hobby) — hosting and environment variables
- **localStorage** — the single source of truth for every mandatory feature AND every Pro feature except the LLM chat (the core makes zero network calls — that guarantee is unchanged)
- **Node's built-in `node --test`** — unit tests (no third-party test runner)
- **AI assistance:** built as a guided pair-programming session with an AI coding assistant (Z.ai GLM) from a detailed written blueprint; the developer reviewed, tested and verified every feature. No AI-generated user data is shown in the app — the demo data is fictional.

## Run it locally

```bash
git clone <your-fork-or-this-repo>
cd studysprint
npm install
cp .env.example .env   # optional: only needed for the cloud layer
npx prisma generate    # generates the Prisma client (also runs in `npm run build`)
npx prisma migrate dev # only for the optional backup layer (PostgreSQL)
npm run dev
```

Open http://localhost:3000. **The app works with no database configured at all** (guest mode): `DATABASE_URL` is only used by the optional `/api/sync` + `/api/health` endpoints. With `DATABASE_URL` unset, those endpoints transparently use the portable `node:sqlite` backup store (`$DATA_DIR/studysprint-backups.db`), which is exactly how the ZCode Sites deployment runs — no database server, no secret, cloud sync still works. With it set (Vercel environment settings — the only secret in the project) the Prisma + PostgreSQL backend is used; `.env` is git-ignored from the first commit and `.env.example` carries a placeholder only.

Useful scripts: `npm run dev` (develop), `npm test` (unit tests), `npm run build` (Prisma generate + production build), `npm run lint` (ESLint), `npm run db:migrate` (local migration).

## Honest limitations and next steps

- Backup codes are capability tokens: anyone holding a code can restore that snapshot. Fine for study logs; not a security boundary.
- Snapshot sync is whole-snapshot, last-write-wins — two devices backing up to the same code overwrite each other. Row-level merge was deliberately skipped: it adds conflict resolution the rubric never rewards.
- The LLM coach needs the server; the rule-based tips cover the same ground offline. The chat history persists in the browser only (and deliberately does NOT ride with backup codes — chats are disposable, study data is not).
- Daily reminders fire only while a StudySprint tab is open — there is no push server behind them; that is the honest price of an account-free app.
- The weekly review and the coach chat are disposable coaching material: they persist in this browser but deliberately do NOT ride with backup codes (study data does).
- Teacher-facing printable report templates remain the natural next step.

---

*Built for the IAIB 2026 Ignite AI Buildathon — Screening Round. All demo data is fictional; the app never asks for real personal details, stores no accounts, and sends nothing to any server unless you press "Back up to cloud".*
