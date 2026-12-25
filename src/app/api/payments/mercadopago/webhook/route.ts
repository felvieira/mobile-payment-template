import { NextRequest, NextResponse } from 'next/server'
import { getMPPayment } from '@/lib/mercadopago/payments'
import { getMPCharge, syncMPCharge, syncMPChargeRefund, syncMPSubscription } from '@/lib/mercadopago/subscriptions'
import { validateMPWebhookSignature } from '@/lib/mercadopago/webhooks'
import { settleOrder } from '@/lib/orders'

const PAYMENT_STATUS: Record<string, 'PAID' | 'FAILED' | 'REFUNDED'> = {
  approved: 'PAID',
  rejected: 'FAILED',
  cancelled: 'FAILED',
  refunded: 'REFUNDED',
  charged_back: 'REFUNDED',
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null)
  // O Mercado Pago assina o data.id da URL, não o do corpo.
  const dataId = req.nextUrl.searchParams.get('data.id') ?? String(body?.data?.id ?? '')

  const secret = process.env.MERCADOPAGO_WEBHOOK_SECRET
  if (secret) {
    const signature = req.headers.get('x-signature') ?? ''
    const requestId = req.headers.get('x-request-id') ?? ''
    if (!validateMPWebhookSignature(signature, requestId, dataId, secret)) {
      return NextResponse.json({ error: 'invalid signature' }, { status: 401 })
    }
  } else if (process.env.NODE_ENV === 'production') {
    console.error('[MP Webhook] MERCADOPAGO_WEBHOOK_SECRET não configurado')
    return NextResponse.json({ error: 'webhook secret not configured' }, { status: 401 })
  }

  if (!dataId) return NextResponse.json({ received: true, ignored: true })

  try {
    const type = req.nextUrl.searchParams.get('type') ?? body?.type
    if (type === 'subscription_preapproval') {
      await syncMPSubscription(dataId)
    } else if (type === 'subscription_authorized_payment') {
      const charge = await getMPCharge(dataId)
      await syncMPSubscription(charge.preapproval_id)
      await syncMPCharge(charge)
    } else if (type === 'payment') {
      const payment = await getMPPayment(dataId)
      await syncMPChargeRefund(payment)
      const status = PAYMENT_STATUS[payment.status]
      if (status && payment.external_reference) {
        await settleOrder(payment.external_reference, status, String(payment.id), payment)
      }
    }
    return NextResponse.json({ received: true })
  } catch (error) {
    // 500 faz o Mercado Pago reenviar a notificação.
    console.error('[MP Webhook] Erro:', error)
    return NextResponse.json({ error: 'processing failed' }, { status: 500 })
  }
}
