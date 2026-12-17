// GET /api/health - day-one deploy smoke test (blueprint Section 9.1).
// 200 { ok: true, db: "up" } when the backup store ping succeeds,
// 500 { ok: false, db: "down" } when it does not.

import { NextResponse, connection } from 'next/server'
import { getBackupStore } from '@/lib/backup-store'

export async function GET() {
  // A live database check must be evaluated per request, never baked into a
  // static response at build time. connection() opts this handler into
  // dynamic rendering (cacheComponents would otherwise try to prerender it).
  await connection()
  try {
    const store = await getBackupStore()
    await store.ping()
    return NextResponse.json({ ok: true, db: 'up' })
  } catch (error) {
    console.error('[health] backup store ping failed:', error)
    return NextResponse.json({ ok: false, db: 'down' }, { status: 500 })
  }
}
