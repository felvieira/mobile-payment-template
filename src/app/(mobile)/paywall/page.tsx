import { redirect } from 'next/navigation'
import { getSessionUser } from '@/lib/auth'
import { prisma } from '@/lib/db'
import { findActiveSubscription } from '@/lib/subscriptions'
import { PaywallOptions } from './paywall-options'

export default async function PaywallPage() {
  const user = await getSessionUser()
  if (user && (await findActiveSubscription(user.id))) redirect('/status')
  const account = user && (await prisma.user.findUnique({
    where: { id: user.id },
    select: { id: true, appAccountToken: true },
  }))
  return <PaywallOptions account={account ?? undefined} />
}
