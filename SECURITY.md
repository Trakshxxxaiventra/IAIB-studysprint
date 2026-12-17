# StudySprint Security Review

Scope: every API route, every client render path, the localStorage import/restore
pipeline, the CSV export/import, the service worker, and the dependency tree.
Full audit performed before the review below; each finding was fixed and
verified by an automated script (`scripts/verify-security.mjs` at the repo root
of the development sandbox) plus 183 unit tests.

## Fixed in this pass

| # | Threat | Severity | Fix |
|---|--------|----------|-----|
| 1 | Unbounded `/api/sync` payloads: no array caps (a million records) and no string length caps (a 10 MB subject) passed validation into storage | High | `SNAPSHOT_LIMITS` array caps + per-field length caps in `validateSnapshot` / structure validators — oversized payloads are rejected (400) before touching the store |
| 2 | No rate limiting: backup-code brute force, sync spam, uncapped LLM route abuse | High | Per-IP fixed-window limiter (`src/lib/api-guards.ts`) on every POST route and the sync GET (429 + `Retry-After`-style messaging) |
| 3 | CSV formula injection: subjects starting `=`, `+`, `-`, `@` executed as formulas when the export was opened in Excel/LibreOffice | Medium | `csvCell` prefixes a protective apostrophe on dangerous cells (`src/lib/insights.ts`) |
| 4 | Clickjacking: the app could be framed and the destructive "clear all data" button clickjacked | Medium | CSP `frame-ancestors 'self'` (+ the sandbox preview origin) via `next.config.ts` headers |
| 5 | Missing hardening headers | Medium | CSP, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, HSTS on every response |
| 6 | Cross-site browser writes to `/api/sync` (CSRF-style) | Low | Origin/host check — browser cross-site POSTs get 403; the documented open API (no Origin header) is unchanged |
| 7 | Request-body transport size unbounded before parse | Low | Content-Length caps (1 MB sync, 100-200 KB LLM routes) → 413 |
| 8 | Personal data in shared proxy caches | Low | `Cache-Control: no-store` on the sync GET response |

## Verified safe (no change needed)

- **XSS sinks**: no `dangerouslySetInnerHTML` on user/LLM data (only the
  static theme-init script); all LLM tokens, AI plans, AI reviews, generated
  cards, subject names and restored data render as React text nodes.
- **SQL injection**: every query is parameterized (Prisma) or a prepared
  statement (node:sqlite); no string-built SQL exists.
- **Prototype pollution**: the restore/import path coerces named fields
  (String/Number) and dedupes via `Map`; no recursive merge of raw objects.
- **Open redirects**: navigation is a static internal route table plus
  same-origin hashes only.
- **Secrets**: `.env` never ships (stripped from the standalone build);
  backup codes are documented capability tokens, not secrets.
- **npm audit**: the 3 "high" findings are one dev-only chain (`effect` ReDoS
  reachable only through the `prisma` CLI parsing a hostile schema); the
  deployed runtime package contains none of it. Accepted as a dev-only risk.

## Accepted risks (documented, not fixed)

- Backup codes are capability tokens: anyone holding a code can restore (and
  overwrite) that snapshot. This is the documented product design; rate
  limiting bounds guessing to 60 attempts/min against 32^6 keys.
- LLM prompt injection through subject names is possible but low-impact: the
  model only sees the student's own data and its output renders as plain text.
- Cloud rate limiting is per-process: an instance restart clears counters.
