import { NextResponse } from 'next/server'
import { errorResponse, withErrorHandler } from '@/lib/api-middleware'
import { getSessionUser } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { getStripe } from '@/lib/stripe'

async function handler(): Promise<NextResponse> {
  const user = await getSessionUser()
  if (!user) return errorResponse('Unauthorized', 401, 'UNAUTHORIZED')
  const row = await prisma.subscription.findFirst({
    where: { userId: user.id, provider: 'STRIPE' },
    orderBy: { createdAt: 'desc' },
  })
  if (!row) return errorResponse('Nenhuma assinatura Stripe nesta conta', 404, 'NOT_FOUND')

  const { customer } = await getStripe().subscriptions.retrieve(row.providerSubId)
  const portal = await getStripe().billingPortal.sessions.create({
    customer: typeof customer === 'string' ? customer : customer.id,
    return_url: `${process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000'}/status`,
  })
  return NextResponse.json({ url: portal.url })
}

export const POST = withErrorHandler(handler)
