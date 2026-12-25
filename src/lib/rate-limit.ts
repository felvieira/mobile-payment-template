import { NextRequest } from 'next/server'
import { prisma } from '@/lib/db'

export interface RateLimitConfig {
  limit: number
  windowSeconds: number
  /** Separa os contadores de cada rota. */
  keyPrefix: string
}

export const RATE_LIMITS = {
  api: { limit: 100, windowSeconds: 60 },
  payment: { limit: 10, windowSeconds: 60 },
} as const

/**
 * Cada proxy acrescenta ao fim do X-Forwarded-For o IP que viu. Só os últimos
 * valores são confiáveis; o começo da lista pode ter sido enviado pelo cliente.
 * TRUSTED_PROXY_HOPS é o número de proxies na frente do app (Coolify = 1).
 */
function getClientIp(req: NextRequest): string {
  const chain = (req.headers.get('x-forwarded-for') ?? '').split(',').map((ip) => ip.trim())
  const hops = Number(process.env.TRUSTED_PROXY_HOPS) || 1
  return chain.at(-hops) || 'unknown'
}

/** O contador fica no PostgreSQL, então vale para todas as instâncias do app. */
export async function checkRateLimit(
  req: NextRequest,
  config: RateLimitConfig
): Promise<{ allowed: boolean }> {
  const key = `${config.keyPrefix}:${getClientIp(req)}`
  const now = new Date()
  const resetAt = new Date(now.getTime() + config.windowSeconds * 1000)
  const [row] = await prisma.$queryRaw<{ count: number }[]>`
    INSERT INTO "RateLimit" ("key", "count", "resetAt") VALUES (${key}, 1, ${resetAt})
    ON CONFLICT ("key") DO UPDATE SET
      "count" = CASE WHEN "RateLimit"."resetAt" <= ${now} THEN 1 ELSE "RateLimit"."count" + 1 END,
      "resetAt" = CASE WHEN "RateLimit"."resetAt" <= ${now} THEN ${resetAt} ELSE "RateLimit"."resetAt" END
    RETURNING "count"
  `
  if (Math.random() < 0.01) await prisma.rateLimit.deleteMany({ where: { resetAt: { lt: now } } })
  return { allowed: row.count <= config.limit }
}
