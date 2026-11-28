import { NextResponse } from 'next/server'
import { getStripe } from '@/lib/stripe'
import { auth } from '@/lib/auth'
import { isAdmin } from '@/lib/auth/admin'
import { prisma } from '@/lib/db'
import { z } from 'zod'

const cancelSubscriptionSchema = z.object({
  subscriptionId: z.string(),
})

export async function POST(request: Request) {
  try {
    const session = await auth()
    if (!session?.user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const body = await request.json()
    const { subscriptionId } = cancelSubscriptionSchema.parse(body)

    // Verify the subscription exists and belongs to the authenticated user
    const dbSubscription = await prisma.subscription.findFirst({
      where: { providerSubId: subscriptionId, provider: 'STRIPE' },
    })

    if (!dbSubscription) {
      return NextResponse.json({ error: 'Subscription not found' }, { status: 404 })
    }

    if (
      dbSubscription.userId !== session.user.id &&
      !isAdmin(session.user.email)
    ) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    // Cancel subscription at the provider
    const subscription = await getStripe().subscriptions.cancel(subscriptionId)

    // Reflect the new status in the DB
    await prisma.subscription.update({
      where: { id: dbSubscription.id },
      data: { status: subscription.status },
    })

    return NextResponse.json({
      success: true,
      subscription,
    })
  } catch (error: any) {
    console.error('Error canceling subscription:', error)
    return NextResponse.json(
      { error: error.message || 'Internal server error' },
      { status: 500 }
    )
  }
}
