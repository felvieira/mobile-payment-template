import { prisma } from '@/lib/db'

export type PlanLimits = Record<string, number | null>
export type Plans = Record<string, PlanLimits>

/** Configure product IDs and feature limits in the app that consumes this starter. */
export async function consumeQuota(userId: string, feature: string, plans: Plans) {
  if (!userId || !feature || !plans.free) throw new Error('Usuário, recurso e plano gratuito são obrigatórios')
  const now = new Date()
  const subscription = await prisma.subscription.findFirst({
    where: {
      userId,
      status: { in: ['active', 'trialing'] },
      OR: [{ currentPeriodEnd: null }, { currentPeriodEnd: { gt: now } }],
    },
    orderBy: { createdAt: 'desc' },
  })
  const plan = subscription && plans[subscription.planId] ? subscription.planId : 'free'
  const limit = plans[plan][feature]
  if (limit === undefined || (limit !== null && (!Number.isSafeInteger(limit) || limit < 0))) {
    throw new Error('Recurso ou limite de plano inválido')
  }
  if (limit === null) return { allowed: true, plan, limit, used: null }
  if (limit === 0) return { allowed: false, plan, limit, used: 0 }

  const periodStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1))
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
