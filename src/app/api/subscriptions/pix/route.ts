import { NextRequest, NextResponse } from 'next/server'
import { applyPixStatus, createPixCharge, getPixCharge, type PixCharge } from '@/lib/abacatepay'
import { errorResponse, withErrorHandler } from '@/lib/api-middleware'
import { getSessionUser } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { checkRateLimit, RATE_LIMITS } from '@/lib/rate-limit'
import { findActiveSubscription, planPriceCents } from '@/lib/subscriptions'
import { APP_CONFIG } from '../../../../../app.config'

// PIX é pagamento único: libera o plano anual e não renova sozinho.
async function create(request: NextRequest): Promise<NextResponse> {
  const user = await getSessionUser()
  if (!user) return errorResponse('Entre na sua conta para assinar', 401, 'UNAUTHORIZED')
  const rateLimit = await checkRateLimit(request, { ...RATE_LIMITS.payment, keyPrefix: 'subscription-pix' })
  if (!rateLimit.allowed) return errorResponse('Taxa de requisições excedida', 429, 'RATE_LIMIT_EXCEEDED')
  if (await findActiveSubscription(user.id)) {
    return errorResponse('Você já tem uma assinatura ativa', 409, 'ALREADY_SUBSCRIBED')
  }

  const pending = await prisma.subscription.findFirst({
    where: { userId: user.id, provider: 'ABACATEPAY', status: 'pending' },
    orderBy: { createdAt: 'desc' },
  })
  const previous = pending?.rawPayload as unknown as PixCharge | undefined
  // Reaproveita o QR Code só se ainda sobrar tempo para pagar.
  if (previous && new Date(previous.expiresAt).getTime() > Date.now() + 5 * 60 * 1000) {
    return NextResponse.json(previous)
  }

  const pix = await createPixCharge({
    amount: planPriceCents('annual'),
    description: `${APP_CONFIG.name} - Plano anual`,
    expiresIn: 3600,
  })
  const charge: PixCharge = {
    id: pix.id,
    status: pix.status,
    brCode: pix.brCode,
    brCodeBase64: pix.brCodeBase64,
    expiresAt: pix.expiresAt,
  }
  await prisma.subscription.create({
    data: {
      userId: user.id,
      customerEmail: user.email,
      provider: 'ABACATEPAY',
      providerSubId: pix.id,
      status: 'pending',
      planId: 'annual',
      platform: 'web',
      source: 'web',
      cancelAtPeriodEnd: true,
      rawPayload: { ...charge },
    },
  })
  return NextResponse.json(charge)
}

async function status(request: NextRequest): Promise<NextResponse> {
  const user = await getSessionUser()
  if (!user) return errorResponse('Unauthorized', 401, 'UNAUTHORIZED')
  const where = {
    userId: user.id,
    provider: 'ABACATEPAY' as const,
    providerSubId: request.nextUrl.searchParams.get('id') ?? '',
  }
  let sub = await prisma.subscription.findFirst({ where })
  if (!sub) return errorResponse('PIX não encontrado', 404, 'NOT_FOUND')
  if (sub.status === 'pending') {
    const pix = await getPixCharge(sub.providerSubId)
    if (pix.status !== 'PENDING') {
      await applyPixStatus(sub.providerSubId, pix.status, pix)
      sub = await prisma.subscription.findFirstOrThrow({ where })
    }
  }
  return NextResponse.json({ status: sub.status })
}

export const POST = withErrorHandler(create)
export const GET = withErrorHandler(status)
