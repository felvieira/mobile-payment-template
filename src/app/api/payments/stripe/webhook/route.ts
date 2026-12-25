import { NextRequest, NextResponse } from 'next/server'
import type Stripe from 'stripe'
import { settleOrder } from '@/lib/orders'
import { getStripe, recordStripeInvoice, syncStripeRefund, syncStripeSubscription } from '@/lib/stripe'

async function handleEvent(event: Stripe.Event): Promise<void> {
  switch (event.type) {
    case 'checkout.session.completed': {
      const { subscription } = event.data.object
      if (subscription) await syncStripeSubscription(typeof subscription === 'string' ? subscription : subscription.id)
      break
    }
    case 'customer.subscription.created':
    case 'customer.subscription.updated':
    case 'customer.subscription.deleted':
      await syncStripeSubscription(event.data.object.id)
      break
    case 'invoice.paid':
      await recordStripeInvoice(event.data.object)
      break
    case 'charge.refunded':
      await syncStripeRefund(event.data.object.id)
      break
    case 'payment_intent.succeeded':
    case 'payment_intent.payment_failed': {
      const intent = event.data.object
      if (!intent.metadata.orderId) break
      const status = event.type === 'payment_intent.succeeded' ? 'PAID' : 'FAILED'
      await settleOrder(intent.metadata.orderId, status, intent.id, intent)
      break
    }
  }
}

export async function POST(request: NextRequest) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET
  if (!secret) {
    console.error('[Stripe] STRIPE_WEBHOOK_SECRET não configurado')
    return NextResponse.json({ error: 'Webhook não configurado' }, { status: 500 })
  }

  let event: Stripe.Event
  try {
    event = getStripe().webhooks.constructEvent(
      await request.text(),
      request.headers.get('stripe-signature') ?? '',
      secret
    )
  } catch {
    return NextResponse.json({ error: 'Assinatura inválida' }, { status: 400 })
  }

  try {
    await handleEvent(event)
    return NextResponse.json({ received: true })
  } catch (error) {
    // 500 faz a Stripe reenviar o evento.
    console.error(`[Stripe] Falha em ${event.type} ${event.id}:`, error)
    return NextResponse.json({ error: 'Erro interno' }, { status: 500 })
  }
}
