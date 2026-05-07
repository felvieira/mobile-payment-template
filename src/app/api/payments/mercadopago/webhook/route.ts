import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { validateMPWebhookSignature } from '@/lib/mercadopago/webhooks'
import { getMPPayment } from '@/lib/mercadopago/payments'

export async function POST(req: NextRequest) {
  try {
    const body = await req.json()

    // Validate signature if secret is configured
    const webhookSecret = process.env.MERCADOPAGO_WEBHOOK_SECRET
    if (webhookSecret) {
      const xSignature = req.headers.get('x-signature') || ''
      const xRequestId = req.headers.get('x-request-id') || ''
      const dataId = body.data?.id ? String(body.data.id) : ''

      if (xSignature && !validateMPWebhookSignature(xSignature, xRequestId, dataId, webhookSecret)) {
        console.warn('[MP Webhook] Invalid signature')
        // Log but don't reject — MP may resend with different format
      }
    }

    // Handle payment notifications (covers card, PIX, boleto — all use type=payment)
    const paymentId = body.data?.id
    if (!paymentId) {
      return NextResponse.json({ received: true, warning: 'no payment id' })
    }

    if (body.type !== 'payment' && body.action !== 'payment.created' && body.action !== 'payment.updated') {
      return NextResponse.json({ received: true, ignored: true })
    }

    // Fetch real payment status from MP
    const payment = await getMPPayment(String(paymentId))
    const orderId = payment.external_reference

    if (!orderId) {
      return NextResponse.json({ received: true, warning: 'no external_reference' })
    }

    // Map MP status → our OrderStatus
    const statusMap: Record<string, 'PAID' | 'FAILED'> = {
      approved: 'PAID',
      rejected: 'FAILED',
      cancelled: 'FAILED',
    }
    const newStatus = statusMap[payment.status]

    if (newStatus) {
      await prisma.order.updateMany({
        where: { id: orderId },
        data: {
          status: newStatus,
          providerPaymentId: String(payment.id),
          ...(newStatus === 'PAID' && { paidAt: new Date() }),
        },
      })
    }

    return NextResponse.json({ received: true, processed: true, status: payment.status })
  } catch (err) {
    console.error('[MP Webhook] Error:', err)
    return NextResponse.json({ received: true, error: 'processing_failed' })
  }
}
