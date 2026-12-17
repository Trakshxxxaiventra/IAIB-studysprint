// Prisma 7 configuration. The connection URL lives here (for the CLI) and in
// the PrismaPg driver adapter (for the app) - never inside schema.prisma.
// Only DATABASE_URL is ever read. It is set locally in .env (git-ignored)
// and in Vercel's environment settings in production.

import { config } from 'dotenv'

// Locally, prefer the project .env over any inherited shell value
// (override: true). In production there is no .env file, so this is a no-op
// and DATABASE_URL comes from the platform (Vercel) environment instead.
config({ path: '.env', override: true })

import path from 'node:path'
import { defineConfig, env } from 'prisma/config'

export default defineConfig({
  schema: path.join('prisma', 'schema.prisma'),
  migrations: {
    path: path.join('prisma', 'migrations'),
  },
  datasource: {
    url: env('DATABASE_URL'),
  },
})
