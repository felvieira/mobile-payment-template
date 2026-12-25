import { NextRequest, NextResponse } from 'next/server'
import { errorResponse, withErrorHandler } from '@/lib/api-middleware'
import { getSessionUser } from '@/lib/auth'
import { syncPlaySubscription } from '@/lib/google-play'

/** O app chama depois da compra e ao restaurar compras. Só o Google decide se há acesso. */
async function handler(request: NextRequest): Promise<NextResponse> {
  const user = await getSessionUser()
  if (!user) return errorResponse('Unauthorized', 401, 'UNAUTHORIZED')
  const { purchaseToken } = await request.json()
  if (typeof purchaseToken !== 'string' || !purchaseToken) {
    return errorResponse('purchaseToken é obrigatório', 400, 'VALIDATION_ERROR')
  }
  if (!process.env.GOOGLE_PLAY_SERVICE_ACCOUNT_JSON) {
    return errorResponse('Google Play não configurado', 503, 'CONFIGURATION_ERROR')
  }

  const result = await syncPlaySubscription(purchaseToken, user.id)
  if (!result.ok) {
    return result.reason === 'other_user'
      ? errorResponse('Esta compra pertence a outra conta', 409, 'OTHER_USER')
      : errorResponse('Compra inválida', 400, 'INVALID_PURCHASE')
  }
  return NextResponse.json({ status: result.status, currentPeriodEnd: result.currentPeriodEnd })
}

export const POST = withErrorHandler(handler)
