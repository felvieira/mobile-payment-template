import { NextRequest, NextResponse } from 'next/server'
import { isAuthorizedCron } from '@/lib/crypto-utils'
import { prisma } from '@/lib/db'
import { getStripe, recordStripeInvoice, syncStripeRefund, syncStripeSubscription } from '@/lib/stripe'

/** Rede de segurança diária para webhooks da Stripe perdidos. */
export async function POST(request: NextRequest) {
  if (!isAuthorizedCron(request)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  let errored = 0
  const attempt = async (label: string, run: () => Promise<unknown>) => {
    try {
      await run()
    } catch (error) {
      errored++
      console.error(`[Reconcile Stripe] ${label}:`, error)
    }
  }

  const rows = await prisma.subscription.findMany({
    where: { provider: 'STRIPE', status: { notIn: ['canceled', 'incomplete_expired'] } },
    orderBy: { updatedAt: 'asc' },
    take: 500,
  })
  for (const row of rows) await attempt(row.id, () => syncStripeSubscription(row.providerSubId))

  const created = { gte: Math.floor(Date.now() / 1000) - 7 * 24 * 60 * 60 }
  let invoices = 0
  let refunds = 0
  await attempt('faturas', async () => {
    for await (const invoice of getStripe().invoices.list({ status: 'paid', created, limit: 100 })) {
      invoices++
      await attempt(invoice.id ?? 'fatura', () => recordStripeInvoice(invoice))
    }
  })
  await attempt('estornos', async () => {
    for await (const refund of getStripe().refunds.list({ created, limit: 100 })) {
      const charge = typeof refund.charge === 'string' ? refund.charge : refund.charge?.id
      if (!charge) continue
      refunds++
      await attempt(refund.id, () => syncStripeRefund(charge))
    }
  })
  return NextResponse.json({ checked: rows.length, invoices, refunds, errored })
}
