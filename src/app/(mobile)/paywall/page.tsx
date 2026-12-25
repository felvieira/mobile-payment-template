import { redirect } from 'next/navigation'
import { getSessionUser } from '@/lib/auth'
import { findActiveSubscription } from '@/lib/subscriptions'
import { PaywallOptions } from './paywall-options'

export default async function PaywallPage() {
  const user = await getSessionUser()
  if (user && (await findActiveSubscription(user.id))) redirect('/status')
  return <PaywallOptions userId={user?.id} />
}
