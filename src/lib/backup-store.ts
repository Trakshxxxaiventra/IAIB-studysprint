// Server-only backup storage (blueprint Section 9). One narrow interface,
// two interchangeable backends so the SAME endpoints run on any host:
//
//   - DATABASE_URL set    -> Postgres through Prisma 7 + the pg driver
//                            adapter (src/lib/db-postgres.ts): the local
//                            preview and Vercel-style production hosts.
//   - DATABASE_URL unset  -> node:sqlite (a Node 22.5+ built-in, zero
//                            native dependencies): single-container hosts
//                            such as ZCode Sites, where no database server
//                            exists. The file lives under $DATA_DIR and is
//                            created on first use.
//
// The store is created lazily, once per process, on the first request that
// needs it. Prisma is loaded through a dynamic import, so hosts without a
// database never load (or ship a running copy of) the Prisma runtime at all.

import fs from 'node:fs'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'

/** A stored snapshot, normalized across both backends. */
export interface StoredBackup {
  code: string
  payload: object
  updatedAt: Date
}

/** The slice of storage the sync endpoints need (blueprint Section 9.1). */
export interface BackupStore {
  readonly kind: 'postgres' | 'sqlite'
  /** Rejects when the backend cannot be reached at all. */
  ping(): Promise<void>
  /** Insert or overwrite the snapshot stored under a code (last write wins). */
  upsertBackup(code: string, payload: object): Promise<StoredBackup>
  /** Fetch the snapshot stored under a code, or null when there is none. */
  findBackup(code: string): Promise<StoredBackup | null>
}

/**
 * Zero-dependency backend built on node:sqlite. One table mirrors the Prisma
 * Backup model; the JSON payload is stored as TEXT and the timestamp as an
 * ISO 8601 string. The single process serves requests one at a time, so the
 * synchronous SQLite API is exactly the right tool (no async ceremony).
 */
class SqliteBackupStore implements BackupStore {
  readonly kind = 'sqlite' as const

  constructor(private readonly file: string) {}

  private db: DatabaseSync | null = null

  private connect(): DatabaseSync {
    if (this.db) return this.db
    fs.mkdirSync(path.dirname(this.file), { recursive: true })
    const db = new DatabaseSync(this.file)
    db.exec(
      'CREATE TABLE IF NOT EXISTS Backup (' +
        'code TEXT PRIMARY KEY, ' +
        'payload TEXT NOT NULL, ' +
        'updatedAt TEXT NOT NULL)'
    )
    this.db = db
    return db
  }

  async ping(): Promise<void> {
    this.connect().prepare('SELECT 1 AS ok').get()
  }

  async upsertBackup(code: string, payload: object): Promise<StoredBackup> {
    const payloadJson = JSON.stringify(payload)
    const updatedAt = new Date()
    this.connect()
      .prepare(
        'INSERT INTO Backup (code, payload, updatedAt) VALUES (?, ?, ?) ' +
          'ON CONFLICT(code) DO UPDATE SET payload = excluded.payload, updatedAt = excluded.updatedAt'
      )
      .run(code, payloadJson, updatedAt.toISOString())
    // The caller (POST /api/sync) already guarantees a plain JSON payload.
    return { code, payload, updatedAt }
  }

  async findBackup(code: string): Promise<StoredBackup | null> {
    const row = this.connect()
      .prepare('SELECT payload, updatedAt FROM Backup WHERE code = ?')
      .get(code) as { payload: string; updatedAt: string } | undefined
    if (!row) return null
    return {
      code,
      payload: JSON.parse(row.payload) as object,
      updatedAt: new Date(row.updatedAt),
    }
  }
}

let storePromise: Promise<BackupStore> | null = null

/** The process-wide backup store, created on first use (never at import time). */
export function getBackupStore(): Promise<BackupStore> {
  if (!storePromise) {
    storePromise = createBackupStore().catch((error) => {
      // Never cache a failed startup: the next request tries again.
      storePromise = null
      throw error
    })
  }
  return storePromise
}

async function createBackupStore(): Promise<BackupStore> {
  const databaseUrl = process.env.DATABASE_URL
  if (databaseUrl) {
    // Loaded ONLY when a database is actually configured. Hosts running the
    // sqlite backend never load Prisma, the pg driver, or its WASM engine.
    const { createPostgresBackupStore } = await import('./db-postgres')
    return createPostgresBackupStore(databaseUrl)
  }
  const file =
    process.env.BACKUP_DB_FILE ??
    path.join(process.env.DATA_DIR ?? '.', 'studysprint-backups.db')
  return new SqliteBackupStore(file)
}
