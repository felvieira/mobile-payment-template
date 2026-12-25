import { NextRequest, NextResponse } from 'next/server'
import { withErrorHandler, errorResponse } from '@/lib/api-middleware'
import { createCardPayment } from '@/lib/mercadopago/payments'
import { prisma } from '@/lib/db'
import { checkRateLimit, RATE_LIMITS } from '@/lib/rate-limit'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function handler(req: NextRequest): Promise<NextResponse<any>> {
  const rateLimit = await checkRateLimit(req, { ...RATE_LIMITS.payment, keyPrefix: 'mp-card' })
  if (!rateLimit.allowed) return errorResponse('Taxa de requisições excedida', 429, 'RATE_LIMIT_EXCEEDED')

  const body = await req.json()
  const { token, installments, paymentMethodId, issuerId, productId,
          customerEmail, customerName, customerTaxId } = body

  if (!token || !installments || !paymentMethodId || !productId || !customerEmail) {
    return errorResponse('Missing required fields: token, installments, paymentMethodId, productId, customerEmail', 400, 'VALIDATION_ERROR')
  }

  const product = await prisma.product.findUnique({ where: { id: productId } })
  if (!product?.active) return errorResponse('Product not found', 404, 'NOT_FOUND')

  const order = await prisma.order.create({
    data: {
      productId: product.id,
      customerEmail,
      customerName: customerName || null,
      customerTaxId: customerTaxId || null,
      amount: product.price,
      currency: product.currency,
      status: 'PENDING',
      paymentMethod: 'CREDIT_CARD',
      paymentProvider: 'MERCADOPAGO',
    },
  })

  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000'
  const nameParts = (customerName || customerEmail).split(' ')
  const firstName = nameParts[0]
  const lastName = nameParts.slice(1).join(' ') || undefined

  const payment = await createCardPayment({
    token,
    installments: Number(installments),
    paymentMethodId,
    issuerId: issuerId || undefined,
    amount: product.price / 100,
    description: product.name,
    externalReference: order.id,
    payer: {
      email: customerEmail,
      first_name: firstName,
      last_name: lastName,
      ...(customerTaxId && { identification: { type: 'CPF' as const, number: customerTaxId } }),
    },
    notificationUrl: `${baseUrl}/api/payments/mercadopago/webhook`,
  })

  const statusMap: Record<string, 'PAID' | 'FAILED' | 'PENDING'> = {
    approved: 'PAID',
    rejected: 'FAILED',
    cancelled: 'FAILED',
    pending: 'PENDING',
    in_process: 'PENDING',
  }
  const newStatus = statusMap[payment.status] || 'PENDING'

  await prisma.order.update({
    where: { id: order.id },
    data: {
      status: newStatus,
      providerPaymentId: String(payment.id),
      ...(newStatus === 'PAID' && { paidAt: new Date() }),
    },
  })

  return NextResponse.json({
    orderId: order.id,
    paymentId: payment.id,
    status: payment.status,
    statusDetail: payment.status_detail,
    redirectUrl: newStatus === 'PAID' ? `${baseUrl}/success?orderId=${order.id}` : undefined,
  })
}

export const POST = withErrorHandler(handler)
