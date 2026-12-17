// POST /api/sync - store a whole snapshot under a 6-character backup code
// (blueprint Section 9.1). Last write wins. The payload is validated with the
// SAME shared rule table the browser form uses before anything touches the
// store; a rejected payload never gets there (400).
//
// Hardening (security pass): per-IP rate limit, a request-body size cap and a
// browser cross-site write block - the open-API contract for non-browser
// clients (curl, the documented restore flow) is unchanged.

import { NextRequest, NextResponse } from 'next/server'
import { getBackupStore, type BackupStore } from '@/lib/backup-store'
import { bodyTooLarge, crossSiteBrowser, rateLimit } from '@/lib/api-guards'
import { isValidBackupCode, normalizeBackupCode } from '@/lib/backup-code'
import { validateSnapshot } from '@/lib/validation'
import { todayStr } from '@/lib/week'

/** 20 snapshot writes per minute per IP; 1 MB is far above any real snapshot. */
const RATE_LIMIT = 20
const MAX_BODY_BYTES = 1_000_000

export async function POST(request: NextRequest) {
  if (!rateLimit(request, 'sync-post', RATE_LIMIT)) {
    return NextResponse.json({ ok: false, error: 'too many requests' }, { status: 429 })
  }
  if (bodyTooLarge(request, MAX_BODY_BYTES)) {
    return NextResponse.json({ ok: false, error: 'payload too large' }, { status: 413 })
  }
  if (crossSiteBrowser(request)) {
    return NextResponse.json({ ok: false, error: 'cross-site writes are not allowed' }, { status: 403 })
  }

  let store: BackupStore
  try {
    store = await getBackupStore()
  } catch (error) {
    console.error('[sync] backup store unavailable:', error)
    return NextResponse.json(
      { ok: false, error: 'database not configured' },
      { status: 503 }
    )
  }

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ ok: false, error: 'invalid payload' }, { status: 400 })
  }

  if (typeof body !== 'object' || body === null) {
    return NextResponse.json({ ok: false, error: 'invalid payload' }, { status: 400 })
  }
  const { code, payload } = body as { code?: unknown; payload?: unknown }

  if (!isValidBackupCode(code)) {
    return NextResponse.json({ ok: false, error: 'invalid code' }, { status: 400 })
  }
  const normalizedCode = normalizeBackupCode(code as string)

  const checked = validateSnapshot(payload, todayStr())
  if (!checked.ok) {
    return NextResponse.json(
      { ok: false, error: 'invalid payload' },
      { status: 400 }
    )
  }

  try {
    // JSON round-trip: guarantees a plain, serializable object for the store
    // (the Postgres Json column on the database backend).
    const payloadJson = JSON.parse(JSON.stringify(checked.data)) as object
    const saved = await store.upsertBackup(normalizedCode, payloadJson)
    return NextResponse.json({ ok: true, code: saved.code, updatedAt: saved.updatedAt })
  } catch {
    return NextResponse.json(
      { ok: false, error: 'could not save the backup right now' },
      { status: 500 }
    )
  }
}
