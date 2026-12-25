import { NextRequest, NextResponse } from 'next/server'
import { applyPixStatus, getPixCharge } from '@/lib/abacatepay'
import { errorResponse, withErrorHandler } from '@/lib/api-middleware'
import { prisma } from '@/lib/db'
import { checkRateLimit, RATE_LIMITS } from '@/lib/rate-limit'

async function handler(request: NextRequest): Promise<NextResponse> {
  const rateLimit = await checkRateLimit(request, { ...RATE_LIMITS.api, keyPrefix: 'pix-status' })
  if (!rateLimit.allowed) return errorResponse('Taxa de requisições excedida', 429, 'RATE_LIMIT_EXCEEDED')

  const orderId = request.nextUrl.searchParams.get('orderId')
  if (!orderId) return errorResponse('orderId é obrigatório', 400, 'MISSING_ORDER_ID')

  let order = await prisma.order.findUnique({ where: { id: orderId } })
  if (!order || order.paymentProvider !== 'ABACATEPAY') {
    return errorResponse('Pedido não encontrado', 404, 'ORDER_NOT_FOUND')
  }

  if (order.status === 'PENDING' && order.providerPaymentId) {
    const pix = await getPixCharge(order.providerPaymentId)
    if (pix.status !== 'PENDING') {
      await applyPixStatus(order.providerPaymentId, pix.status, pix)
      order = await prisma.order.findUniqueOrThrow({ where: { id: orderId } })
    }
  }

  return NextResponse.json({
    orderId: order.id,
    status: order.status,
    paidAt: order.paidAt,
    expiresAt: order.expiresAt,
  })
}

export const GET = withErrorHandler(handler)
