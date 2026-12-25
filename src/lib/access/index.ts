import { prisma } from '@/lib/db'
import { findActiveSubscription } from '@/lib/subscriptions'

export type PlanLimits = Record<string, number | null>
export type Plans = Record<string, PlanLimits>

const monthOf = (date: Date) => new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1))

/** `plans` usa as chaves free, monthly e annual, iguais para todos os provedores. */
export async function consumeQuota(userId: string, feature: string, plans: Plans) {
  if (!userId || !feature || !plans.free) throw new Error('Usuário, recurso e plano gratuito são obrigatórios')
  const now = new Date()
  const subscription = await findActiveSubscription(userId)
  const plan = subscription && plans[subscription.planId] ? subscription.planId : 'free'
  const limit = plans[plan][feature]
  if (limit === undefined || (limit !== null && (!Number.isSafeInteger(limit) || limit < 0))) {
    throw new Error('Recurso ou limite de plano inválido')
  }
  if (limit === null) return { allowed: true, plan, limit, used: null }
  if (limit === 0) return { allowed: false, plan, limit, used: 0 }

  const periodStart = monthOf(now)
  const rows = await prisma.$queryRaw<{ used: number }[]>`
    INSERT INTO "UsageCounter" ("userId", "feature", "periodStart", "used")
    VALUES (${userId}, ${feature}, ${periodStart}, 1)
    ON CONFLICT ("userId", "feature", "periodStart")
    DO UPDATE SET "used" = "UsageCounter"."used" + 1
    WHERE "UsageCounter"."used" < ${limit}
    RETURNING "used"
  `
  return { allowed: rows.length > 0, plan, limit, used: rows[0]?.used ?? limit }
}

/** Devolve uma operação que falhou, no mês em que ela foi descontada. */
export async function refundQuota(userId: string, feature: string, at = new Date()) {
  await prisma.usageCounter.updateMany({
    where: { userId, feature, periodStart: monthOf(at), used: { gt: 0 } },
    data: { used: { decrement: 1 } },
  })
}
