import Stripe from 'stripe'
import { prisma } from '@/lib/db'
import { settleOrder } from '@/lib/orders'
import { isPlan, recordCharge, type Plan } from '@/lib/subscriptions'

let stripe: Stripe | undefined

export function getStripe(): Stripe {
  if (!stripe) {
    const key = process.env.STRIPE_SECRET_KEY
    if (!key) throw new Error('STRIPE_SECRET_KEY não configurada')
    // Sem apiVersion: vale a versão fixada pelo SDK, a mesma dos tipos.
    stripe = new Stripe(key)
  }
  return stripe
}

export function stripePriceId(plan: Plan): string {
  const id = plan === 'annual' ? process.env.STRIPE_AI_ANNUAL_PRICE_ID : process.env.STRIPE_AI_PRICE_ID
  if (!id) throw new Error(`Preço Stripe do plano ${plan} não configurado`)
  return id
}

const objectId = (value: string | { id: string } | null | undefined) =>
  typeof value === 'string' ? value : value?.id

/**
 * Copia para o banco o estado atual da assinatura na Stripe.
 * Consulta a API em vez de usar o evento, porque webhooks chegam repetidos e fora de ordem.
 */
export async function syncStripeSubscription(subscriptionId: string): Promise<boolean> {
  const sub = await getStripe().subscriptions.retrieve(subscriptionId)
  const existing = await prisma.subscription.findUnique({
    where: { provider_providerSubId: { provider: 'STRIPE', providerSubId: sub.id } },
  })
  const userId = existing?.userId ?? sub.metadata.userId
  if (!userId) return false

  const user = await prisma.user.findUnique({ where: { id: userId } })
  const item = sub.items.data[0]
  const data = {
    status: sub.status,
    planId: isPlan(sub.metadata.plan)
      ? sub.metadata.plan
      : item?.price.recurring?.interval === 'year' ? 'annual' : 'monthly',
    currentPeriodStart: item ? new Date(item.current_period_start * 1000) : null,
    currentPeriodEnd: item ? new Date((sub.cancel_at ?? item.current_period_end) * 1000) : null,
    cancelAtPeriodEnd: sub.cancel_at_period_end || sub.cancel_at !== null,
    platform: 'web',
    source: 'web',
  }
  await prisma.subscription.upsert({
    where: { provider_providerSubId: { provider: 'STRIPE', providerSubId: sub.id } },
    create: { userId, customerEmail: user?.email ?? '', provider: 'STRIPE', providerSubId: sub.id, ...data },
    update: data,
  })
  return true
}

export async function recordStripeInvoice(invoice: Stripe.Invoice, refundedAmount = 0): Promise<void> {
  if (!invoice.id || invoice.amount_paid <= 0) return
  const details = invoice.parent?.subscription_details
  const subscriptionId = objectId(details?.subscription)
  if (!subscriptionId) return
  const row = await prisma.subscription.findUnique({
    where: { provider_providerSubId: { provider: 'STRIPE', providerSubId: subscriptionId } },
  })
  await recordCharge({
    provider: 'STRIPE',
    externalId: invoice.id,
    userId: row?.userId ?? details?.metadata?.userId,
    amount: invoice.amount_paid,
    currency: invoice.currency,
    occurredAt: new Date((invoice.status_transitions.paid_at ?? invoice.created) * 1000),
    refundedAmount,
  })
}

/** Registra o estorno no pedido avulso ou na fatura da assinatura. */
export async function syncStripeRefund(chargeId: string): Promise<void> {
  const charge = await getStripe().charges.retrieve(chargeId)
  const intentId = objectId(charge.payment_intent)
  if (!intentId || charge.amount_refunded <= 0) return

  if (charge.metadata.orderId) {
    // O pedido não tem estorno parcial: só muda quando o valor inteiro volta.
    if (charge.refunded) await settleOrder(charge.metadata.orderId, 'REFUNDED', intentId, charge)
    return
  }

  const payments = await getStripe().invoicePayments.list({
    payment: { type: 'payment_intent', payment_intent: intentId },
    limit: 1,
  })
  const invoiceId = objectId(payments.data[0]?.invoice)
  if (invoiceId) await recordStripeInvoice(await getStripe().invoices.retrieve(invoiceId), charge.amount_refunded)
}
