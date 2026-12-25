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

/** Assina valor e descrição de um link de cobrança, para o cliente não poder alterá-los. */
export function signQuickPayment(amount: number, description: string): string {
  const secret = process.env.NEXTAUTH_SECRET
  if (!secret) throw new Error('NEXTAUTH_SECRET não configurado')
  return crypto.createHmac('sha256', secret).update(`quick:${amount}:${description}`).digest('base64url')
}

export function isAuthorizedCron(request: Request): boolean {
  const secret = process.env.CRON_SECRET
  return !!secret && timingSafeEqualStr(request.headers.get('authorization') ?? '', `Bearer ${secret}`)
}
