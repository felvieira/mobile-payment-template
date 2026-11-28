import { NextResponse } from 'next/server'
import { getStripe } from '@/lib/stripe'
import { auth } from '@/lib/auth'
import { isAdmin } from '@/lib/auth/admin'
import { prisma } from '@/lib/db'
import { z } from 'zod'

const portalSchema = z.object({
  returnUrl: z.string().url(),
})

export async function POST(request: Request) {
  try {
    const session = await auth()
    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const body = await request.json()
    const { returnUrl } = portalSchema.parse(body)

    // Derive the Stripe customer from the authenticated user's subscriptions
    // instead of trusting any customerId from the request body.
    const userSubscription = await prisma.subscription.findFirst({
      where: { userId: session.user.id, provider: 'STRIPE' },
      orderBy: { createdAt: 'desc' },
    })

    if (!userSubscription) {
      return NextResponse.json(
        { error: 'No Stripe customer associated with this account' },
        { status: 403 }
      )
    }

    // Resolve the Stripe customer id from the user's subscription.
    const stripeSubscription = await getStripe().subscriptions.retrieve(
      userSubscription.providerSubId
    )
    const customerId =
      typeof stripeSubscription.customer === 'string'
        ? stripeSubscription.customer
        : stripeSubscription.customer.id

    // Ownership re-check: the subscription must belong to the user (or admin).
    if (
      userSubscription.userId !== session.user.id &&
      !isAdmin(session.user.email)
    ) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    const portalSession = await getStripe().billingPortal.sessions.create({
      customer: customerId,
      return_url: returnUrl,
    })

    return NextResponse.json({
      url: portalSession.url,
    })
  } catch (error: any) {
    console.error('Error creating portal session:', error)
    return NextResponse.json(
      { error: error.message || 'Internal server error' },
      { status: 500 }
    )
  }
}
