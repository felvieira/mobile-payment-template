import { NextRequest, NextResponse } from 'next/server'
import { getMPPayment } from '@/lib/mercadopago/payments'
import { prisma } from '@/lib/db'

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url)
  const paymentId = searchParams.get('paymentId')
  const orderId = searchParams.get('orderId')

  if (!paymentId && !orderId) {
    return NextResponse.json({ error: 'paymentId or orderId required' }, { status: 400 })
  }

  let mpPaymentId = paymentId
  if (!mpPaymentId && orderId) {
    const order = await prisma.order.findUnique({ where: { id: orderId } })
    mpPaymentId = order?.providerPaymentId || null
  }

  if (!mpPaymentId) {
    return NextResponse.json({ error: 'Payment not found' }, { status: 404 })
  }

  try {
    const payment = await getMPPayment(mpPaymentId)
    return NextResponse.json({
      id: payment.id,
      status: payment.status,
      statusDetail: payment.status_detail,
      paymentMethodId: payment.payment_method_id,
      amount: payment.transaction_amount,
    })
  } catch (err) {
    return NextResponse.json({ error: 'Failed to fetch payment' }, { status: 500 })
  }
}
