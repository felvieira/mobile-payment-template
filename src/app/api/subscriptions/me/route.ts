import { NextResponse } from 'next/server'
import { getSessionUser } from '@/lib/auth'
import { findActiveSubscription } from '@/lib/subscriptions'

export async function GET() {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const sub = await findActiveSubscription(user.id)
  return NextResponse.json({
    subscription: sub && {
      id: sub.id,
      provider: sub.provider,
      status: sub.status,
      planId: sub.planId,
      currentPeriodEnd: sub.currentPeriodEnd,
      cancelAtPeriodEnd: sub.cancelAtPeriodEnd,
    },
  })
}
