import { NextResponse } from 'next/server'
import { errorResponse, withErrorHandler } from '@/lib/api-middleware'
import { getSessionUser } from '@/lib/auth'
import { cancelMPSubscription, syncMPSubscription } from '@/lib/mercadopago/subscriptions'
import { getStripe, syncStripeSubscription } from '@/lib/stripe'
import { findActiveSubscription } from '@/lib/subscriptions'

/** Desliga a renovação. O acesso continua até o fim do período pago. */
async function handler(): Promise<NextResponse> {
  const user = await getSessionUser()
  if (!user) return errorResponse('Unauthorized', 401, 'UNAUTHORIZED')
  const sub = await findActiveSubscription(user.id)
  if (!sub) return errorResponse('Nenhuma assinatura ativa', 404, 'NOT_FOUND')

  if (sub.provider === 'STRIPE') {
    await getStripe().subscriptions.update(sub.providerSubId, { cancel_at_period_end: true })
    await syncStripeSubscription(sub.providerSubId)
  } else if (sub.provider === 'MERCADOPAGO') {
    await cancelMPSubscription(sub.providerSubId)
    await syncMPSubscription(sub.providerSubId)
  } else if (sub.provider === 'GOOGLE_PLAY' || sub.provider === 'APP_STORE') {
    return errorResponse('Cancele a assinatura na loja do seu celular', 400, 'MANAGED_BY_STORE')
  }
  return NextResponse.json({ success: true })
}

export const POST = withErrorHandler(handler)
