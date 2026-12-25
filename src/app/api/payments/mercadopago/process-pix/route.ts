import { NextRequest, NextResponse } from 'next/server'
import { withErrorHandler, errorResponse } from '@/lib/api-middleware'
import { createPixPayment } from '@/lib/mercadopago/payments'
import { prisma } from '@/lib/db'
import { checkRateLimit, RATE_LIMITS } from '@/lib/rate-limit'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function handler(req: NextRequest): Promise<NextResponse<any>> {
  const rateLimit = await checkRateLimit(req, { ...RATE_LIMITS.payment, keyPrefix: 'mp-pix' })
  if (!rateLimit.allowed) return errorResponse('Taxa de requisições excedida', 429, 'RATE_LIMIT_EXCEEDED')

  const body = await req.json()
  const { productId, customerEmail, customerName, customerTaxId } = body

  if (!productId || !customerEmail) {
    return errorResponse('Missing required fields: productId, customerEmail', 400, 'VALIDATION_ERROR')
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
      paymentMethod: 'PIX',
      paymentProvider: 'MERCADOPAGO',
      expiresAt: new Date(Date.now() + 30 * 60 * 1000),
    },
  })

  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000'
  const nameParts = (customerName || customerEmail).split(' ')
  const firstName = nameParts[0]
  const lastName = nameParts.slice(1).join(' ') || undefined

  const payment = await createPixPayment({
    amount: product.price / 100,
    description: product.name,
    externalReference: order.id,
    payer: {
      email: customerEmail,
      first_name: firstName,
      last_name: lastName,
      ...(customerTaxId && { identification: { type: 'CPF' as const, number: customerTaxId } }),
    },
    expirationMinutes: 30,
    notificationUrl: `${baseUrl}/api/payments/mercadopago/webhook`,
  })

  await prisma.order.update({
    where: { id: order.id },
    data: { providerPaymentId: String(payment.id) },
  })

  return NextResponse.json({
    orderId: order.id,
    paymentId: payment.id,
    status: payment.status,
    qrCode: payment.point_of_interaction?.transaction_data?.qr_code,
    qrCodeBase64: payment.point_of_interaction?.transaction_data?.qr_code_base64,
    ticketUrl: payment.point_of_interaction?.transaction_data?.ticket_url,
  })
}

export const POST = withErrorHandler(handler)
