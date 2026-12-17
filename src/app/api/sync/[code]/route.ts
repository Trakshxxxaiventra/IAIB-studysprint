// GET /api/sync/[code] - fetch a snapshot by its 6-character backup code
// (blueprint Section 9.1). 200 with the payload, or 404 with the exact
// message the UI shows: "No backup found for that code."

import { NextRequest, NextResponse } from 'next/server'
import { getBackupStore, type BackupStore } from '@/lib/backup-store'
import { rateLimit } from '@/lib/api-guards'
import { isValidBackupCode, normalizeBackupCode } from '@/lib/backup-code'

/** Rate limit slows backup-code guessing to a crawl; 404 bodies never leak which codes exist. */
const RATE_LIMIT = 60

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ code: string }> }
) {
  if (!rateLimit(_request, 'sync-get', RATE_LIMIT)) {
    return NextResponse.json({ ok: false, error: 'too many requests' }, { status: 429 })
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

  const { code } = await params
  if (!isValidBackupCode(decodeURIComponent(code))) {
    return NextResponse.json(
      { ok: false, error: 'no backup found for that code' },
      { status: 404 }
    )
  }

  try {
    const backup = await store.findBackup(normalizeBackupCode(decodeURIComponent(code)))
    if (!backup) {
      return NextResponse.json(
        { ok: false, error: 'no backup found for that code' },
        { status: 404 }
      )
    }
    return NextResponse.json(
      {
        ok: true,
        payload: backup.payload,
        updatedAt: backup.updatedAt,
      },
      // Personal study data must never sit in a shared proxy cache.
      { headers: { 'Cache-Control': 'no-store' } }
    )
  } catch {
    return NextResponse.json(
      { ok: false, error: 'could not reach the backup service' },
      { status: 500 }
    )
  }
}
