import { prisma } from '@/lib/db'
import type { PaymentProvider } from '@/generated/prisma/client'
import { APP_CONFIG } from '../../app.config'

export type Plan = 'monthly' | 'annual'

export function isPlan(value: unknown): value is Plan {
  return value === 'monthly' || value === 'annual'
}

export function planPriceCents(plan: Plan): number {
  return Math.round(APP_CONFIG.pricing[plan] * 100)
}

/** Assinatura que dá acesso agora, de qualquer provedor. */
export function findActiveSubscription(userId: string) {
  return prisma.subscription.findFirst({
    where: {
      userId,
      status: { in: ['active', 'trialing'] },
      OR: [{ currentPeriodEnd: null }, { currentPeriodEnd: { gt: new Date() } }],
    },
    orderBy: { createdAt: 'desc' },
  })
}

/** Grava uma cobrança confirmada. O valor estornado só aumenta, então a ordem dos eventos não importa. */
export async function recordCharge(entry: {
  provider: PaymentProvider
  externalId: string
  userId?: string | null
  amount: number
  currency: string
  occurredAt: Date
  refundedAmount?: number
}): Promise<void> {
  const { provider, externalId, refundedAmount = 0, ...data } = entry
  await prisma.ledgerEntry.upsert({
    where: { provider_externalId: { provider, externalId } },
    create: { provider, externalId, refundedAmount, ...data, currency: data.currency.toUpperCase() },
    update: {},
  })
  if (refundedAmount > 0) {
    await prisma.ledgerEntry.updateMany({
      where: { provider, externalId, refundedAmount: { lt: refundedAmount } },
      data: { refundedAmount },
    })
  }
}
