// Backup codes (blueprint Section 9.2): 6 characters from a 32-character
// unambiguous alphabet - digits 2-9 plus letters A-Z without I and O, so
// 0/O and 1/I can never be confused. Codes are capability tokens, not
// secrets: anyone with a code can restore that snapshot (stated in the UI).

export const CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'
export const CODE_LENGTH = 6

/** Generate a fresh 6-character backup code (crypto randomness). */
export function generateBackupCode(): string {
  const bytes = new Uint8Array(CODE_LENGTH)
  if (typeof crypto !== 'undefined' && 'getRandomValues' in crypto) {
    crypto.getRandomValues(bytes)
  } else {
    for (let i = 0; i < CODE_LENGTH; i++) bytes[i] = Math.floor(Math.random() * 256)
  }
  // Rejection sampling: resample out-of-range bytes so every code character is
  // uniformly distributed across the 32-character alphabet.
  const limit = Math.floor(256 / CODE_ALPHABET.length) * CODE_ALPHABET.length // 256
  let out = ''
  while (out.length < CODE_LENGTH) {
    const next = new Uint8Array(CODE_LENGTH)
    if (typeof crypto !== 'undefined' && 'getRandomValues' in crypto) {
      crypto.getRandomValues(next)
    } else {
      for (let i = 0; i < CODE_LENGTH; i++) next[i] = Math.floor(Math.random() * 256)
    }
    for (let i = 0; i < next.length && out.length < CODE_LENGTH; i++) {
      if (next[i] < limit) out += CODE_ALPHABET[next[i] % CODE_ALPHABET.length]
    }
  }
  return out
}

/** Is this a well-formed backup code? (6 chars from the alphabet.) */
export function isValidBackupCode(code: unknown): boolean {
  if (typeof code !== 'string') return false
  const upper = code.toUpperCase()
  if (upper.length !== CODE_LENGTH) return false
  for (const ch of upper) {
    if (!CODE_ALPHABET.includes(ch)) return false
  }
  return true
}

/** Normalize what the user typed (trim, uppercase) for the restore request. */
export function normalizeBackupCode(input: string): string {
  return input.trim().toUpperCase()
}
