// Shared API guards (security hardening pass): per-IP fixed-window rate
// limiting, request-body size caps and a browser cross-site write block.
//
// Design notes:
//   - The client IP is the LAST entry of x-forwarded-for. The platform's proxy
//     appends the real remote address, so the last hop is the one it observed;
//     client-supplied spoofed entries sit in front of it and are ignored. With
//     no proxy in front (local preview), everything shares one bucket.
//   - The rate limiter is in-memory and per-process: one instance per site is
//     the deployment model anyway, and a restart simply clears the counters.
//   - Body size is checked from Content-Length (every real client sends it);
//     a chunked body without Content-Length falls through to the payload
//     caps in validateSnapshot, which bound what is parsed and stored.

import type { NextRequest } from 'next/server'

/** Client IP as observed by the platform proxy ('local' when none). */
export function clientIp(request: NextRequest): string {
  const xff = request.headers.get('x-forwarded-for')
  if (!xff) return 'local'
  const last = xff.split(',').pop()?.trim()
  return last || 'local'
}

interface Window {
  count: number
  resetAt: number
}

const windows = new Map<string, Window>()
let sweepCounter = 0

/**
 * Fixed-window rate limit. True when the request is allowed; false when the
 * caller must answer 429. Windows are keyed `bucket:ip`.
 */
export function rateLimit(
  request: NextRequest,
  bucket: string,
  limit: number,
  windowMs = 60_000
): boolean {
  const key = `${bucket}:${clientIp(request)}`
  const now = Date.now()
  const entry = windows.get(key)
  if (!entry || entry.resetAt <= now) {
    windows.set(key, { count: 1, resetAt: now + windowMs })
  } else {
    entry.count += 1
  }
  // Occasional sweep keeps the map bounded without a timer per request.
  if (++sweepCounter % 512 === 0) {
    for (const [k, w] of windows) {
      if (w.resetAt + windowMs <= now) windows.delete(k)
    }
  }
  return windows.get(key)!.count <= limit
}

/** True when Content-Length exceeds the cap (caller answers 413). */
export function bodyTooLarge(request: NextRequest, maxBytes: number): boolean {
  const raw = request.headers.get('content-length')
  if (!raw) return false
  const length = Number(raw)
  return Number.isFinite(length) && length > maxBytes
}

/**
 * Browser cross-site write block for open endpoints. When a browser sends an
 * Origin header (it always does on cross-site POSTs), the origin's host must
 * match the request's own host or the host the proxy forwarded it under;
 * anything else is a cross-site form/fetch replay and is refused. Non-browser
 * clients send no Origin and pass - the documented open API is unchanged.
 */
export function crossSiteBrowser(request: NextRequest): boolean {
  const origin = request.headers.get('origin')
  if (!origin) return false
  let originHost: string
  try {
    originHost = new URL(origin).host
  } catch {
    return true // malformed Origin: treat as hostile
  }
  const hosts = [
    request.headers.get('host'),
    request.headers.get('x-forwarded-host'),
  ].filter((h): h is string => typeof h === 'string')
  return !hosts.some((h) => h === originHost || h.split(',').map((s) => s.trim()).includes(originHost))
}
