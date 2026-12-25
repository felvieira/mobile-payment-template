import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { errorResponse, withErrorHandler } from '@/lib/api-middleware'
import { getSessionUser } from '@/lib/auth'
import { createMPSubscription, syncMPSubscription } from '@/lib/mercadopago/subscriptions'
import { checkRateLimit, RATE_LIMITS } from '@/lib/rate-limit'
import { getStripe, stripePriceId } from '@/lib/stripe'
import { findActiveSubscription } from '@/lib/subscriptions'

const schema = z.object({
  provider: z.enum(['STRIPE', 'MERCADOPAGO']),
  plan: z.enum(['monthly', 'annual']),
})

/** Abre o checkout de assinatura do provedor e devolve a URL. */
async function handler(request: NextRequest): Promise<NextResponse> {
  const user = await getSessionUser()
  if (!user) return errorResponse('Entre na sua conta para assinar', 401, 'UNAUTHORIZED')
  const rateLimit = await checkRateLimit(request, { ...RATE_LIMITS.payment, keyPrefix: 'subscription' })
  if (!rateLimit.allowed) return errorResponse('Taxa de requisições excedida', 429, 'RATE_LIMIT_EXCEEDED')

  const { provider, plan } = schema.parse(await request.json())
  if (await findActiveSubscription(user.id)) {
    return errorResponse('Você já tem uma assinatura ativa', 409, 'ALREADY_SUBSCRIBED')
  }

  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000'
  if (provider === 'MERCADOPAGO') {
    const subscription = await createMPSubscription(user, plan, `${siteUrl}/status`)
    await syncMPSubscription(subscription.id)
    return NextResponse.json({ url: subscription.init_point })
  }

  const metadata = { userId: user.id, plan }
  const checkout = await getStripe().checkout.sessions.create({
    mode: 'subscription',
    line_items: [{ price: stripePriceId(plan), quantity: 1 }],
    customer_email: user.email,
    metadata,
    subscription_data: { metadata },
    success_url: `${siteUrl}/status`,
    cancel_url: `${siteUrl}/paywall`,
  })
  return NextResponse.json({ url: checkout.url })
}

export const POST = withErrorHandler(handler)
