// Postgres backend for the backup store (src/lib/backup-store.ts). Loaded
// ONLY through a dynamic import, and only when DATABASE_URL is set.
//
// Prisma 7 talks to PostgreSQL through the @prisma/adapter-pg driver adapter
// (the legacy "prisma-client-js" generator no longer exists; the supported
// generator is "prisma-client" - see prisma/schema.prisma). The generated
// client lives in src/generated/prisma, checked into the repo.

import { PrismaClient } from '../generated/prisma/client.ts'
import { PrismaPg } from '@prisma/adapter-pg'
import type { BackupStore, StoredBackup } from './backup-store'

class PostgresBackupStore implements BackupStore {
  readonly kind = 'postgres' as const
  private readonly client: PrismaClient

  constructor(connectionString: string) {
    this.client = new PrismaClient({
      adapter: new PrismaPg({ connectionString, max: 5 }),
    })
  }

  async ping(): Promise<void> {
    await this.client.$queryRaw`SELECT 1`
  }

  async upsertBackup(code: string, payload: object): Promise<StoredBackup> {
    const saved = await this.client.backup.upsert({
      where: { code },
      create: { code, payload },
      update: { payload },
      select: { code: true, updatedAt: true },
    })
    return { code: saved.code, payload, updatedAt: saved.updatedAt }
  }

  async findBackup(code: string): Promise<StoredBackup | null> {
    const backup = await this.client.backup.findUnique({
      where: { code },
      select: { payload: true, updatedAt: true },
    })
    if (!backup) return null
    return { code, payload: backup.payload as object, updatedAt: backup.updatedAt }
  }
}

export function createPostgresBackupStore(connectionString: string): BackupStore {
  return new PostgresBackupStore(connectionString)
}
