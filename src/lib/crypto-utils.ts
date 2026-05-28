import crypto from 'crypto'

/**
 * Timing-safe string comparison.
 *
 * Avoids leaking secret length/content via early-exit timing differences.
 * Returns false (instead of throwing) when lengths differ.
 */
export function timingSafeEqualStr(a: string, b: string): boolean {
  const bufA = Buffer.from(a)
  const bufB = Buffer.from(b)
  if (bufA.length !== bufB.length) return false
  return crypto.timingSafeEqual(bufA, bufB)
}
