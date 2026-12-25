import { prisma } from '@/lib/db'
import { planPriceCents, recordCharge, type Plan } from '@/lib/subscriptions'
import { APP_CONFIG } from '../../../app.config'
import { getMPAccessToken } from './config'
import { getMPPayment } from './payments'

interface Preapproval {
  id: string
  status: 'pending' | 'authorized' | 'paused' | 'cancelled'
  external_reference?: string
  init_point: string
  next_payment_date?: string
  auto_recurring: { frequency: number }
  summarized?: { charged_quantity?: number | null }
}

/** Uma cobrança de ciclo. `processed` não significa paga; quem diz isso é o pagamento. */
interface AuthorizedPayment {
  preapproval_id: string
  payment?: { id?: number }
}

async function api<T = Preapproval>(method: 'GET' | 'POST' | 'PUT', path: string, body?: unknown): Promise<T> {
  const res = await fetch(`https://api.mercadopago.com${path}`, {
    method,
    headers: { Authorization: `Bearer ${getMPAccessToken()}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  })
  if (!res.ok) throw new Error(`MP ${path} ${res.status}: ${await res.text()}`)
  return res.json()
}

/** Cria a assinatura pendente; o cliente escolhe o meio de pagamento no init_point. */
export function createMPSubscription(user: { id: string; email: string }, plan: Plan, backUrl: string) {
  return api('POST', '/preapproval', {
    reason: `${APP_CONFIG.name} Premium`,
    external_reference: user.id,
    payer_email: user.email,
    auto_recurring: {
      frequency: plan === 'annual' ? 12 : 1,
      frequency_type: 'months',
      transaction_amount: planPriceCents(plan) / 100,
      currency_id: 'BRL',
    },
    back_url: backUrl,
    status: 'pending',
  })
}

export function cancelMPSubscription(id: string) {
  return api('PUT', `/preapproval/${encodeURIComponent(id)}`, { status: 'cancelled' })
}

/** Copia para o banco o estado atual da assinatura no Mercado Pago. */
export async function syncMPSubscription(id: string): Promise<boolean> {
  const mp = await api('GET', `/preapproval/${encodeURIComponent(id)}`)
  const key = { provider_providerSubId: { provider: 'MERCADOPAGO' as const, providerSubId: mp.id } }
  const existing = await prisma.subscription.findUnique({ where: key })
  const user = await prisma.user.findUnique({ where: { id: existing?.userId ?? mp.external_reference ?? '' } })
  if (!user) return false

  let currentPeriodEnd = existing?.currentPeriodEnd ?? null
  if (mp.status === 'authorized' && mp.next_payment_date) {
    currentPeriodEnd = new Date(mp.next_payment_date)
    // A cobrança do ciclo pode sair horas depois da data prevista.
    currentPeriodEnd.setDate(currentPeriodEnd.getDate() + 3)
  }
  // Quem cancela depois de pagar usa até o fim do período.
  const paidUntilEnd =
    mp.status === 'cancelled' &&
    (mp.summarized?.charged_quantity ?? 0) > 0 &&
    !!currentPeriodEnd && currentPeriodEnd > new Date()
  const status = {
    pending: 'pending',
    authorized: 'active',
    paused: 'paused',
    cancelled: paidUntilEnd ? 'active' : 'canceled',
  }[mp.status]

  const data = {
    status,
    planId: mp.auto_recurring.frequency === 12 ? 'annual' : 'monthly',
    currentPeriodEnd,
    cancelAtPeriodEnd: mp.status === 'cancelled',
    platform: 'web',
    source: 'web',
  }
  await prisma.subscription.upsert({
    where: key,
    create: { userId: user.id, customerEmail: user.email, provider: 'MERCADOPAGO', providerSubId: mp.id, ...data },
    update: data,
  })
  return true
}

export function getMPCharge(id: string) {
  return api<AuthorizedPayment>('GET', `/authorized_payments/${encodeURIComponent(id)}`)
}

export async function listMPCharges(subscriptionId: string): Promise<AuthorizedPayment[]> {
  const query = new URLSearchParams({ preapproval_id: subscriptionId })
  const { results } = await api<{ results: AuthorizedPayment[] }>('GET', `/authorized_payments/search?${query}`)
  return results
}

/** Registra no livro a cobrança de um ciclo e o estorno dela. */
export async function syncMPCharge(charge: AuthorizedPayment): Promise<void> {
  if (!charge.payment?.id) return
  const payment = await getMPPayment(String(charge.payment.id))
  if (!['approved', 'refunded', 'charged_back'].includes(payment.status)) return
  const amount = Math.round(payment.transaction_amount * 100)
  const sub = await prisma.subscription.findUnique({
    where: { provider_providerSubId: { provider: 'MERCADOPAGO', providerSubId: charge.preapproval_id } },
  })
  await recordCharge({
    provider: 'MERCADOPAGO',
    externalId: String(payment.id),
    userId: sub?.userId,
    amount,
    currency: payment.currency_id,
    occurredAt: new Date(payment.date_approved ?? payment.date_created),
    refundedAmount:
      payment.status === 'charged_back' ? amount : Math.round((payment.transaction_amount_refunded ?? 0) * 100),
  })
}

/** Um estorno avisa só o pagamento. Atualiza a cobrança se ela já estiver no livro. */
export async function syncMPChargeRefund(payment: { id: number; status: string; transaction_amount: number; transaction_amount_refunded?: number }) {
  const refundedAmount = Math.round(
    (payment.status === 'charged_back' ? payment.transaction_amount : payment.transaction_amount_refunded ?? 0) * 100
  )
  if (refundedAmount <= 0) return
  await prisma.ledgerEntry.updateMany({
    where: { provider: 'MERCADOPAGO', externalId: String(payment.id), refundedAmount: { lt: refundedAmount } },
    data: { refundedAmount },
  })
}
