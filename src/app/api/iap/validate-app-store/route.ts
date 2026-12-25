import { NextRequest, NextResponse } from 'next/server'
import { errorResponse, withErrorHandler } from '@/lib/api-middleware'
import { isAppStoreConfigured, syncAppStorePurchase } from '@/lib/app-store'
import { getSessionUser } from '@/lib/auth'

/** O app chama depois da compra e ao restaurar compras no iPhone. */
async function handler(request: NextRequest): Promise<NextResponse> {
  const user = await getSessionUser()
  if (!user) return errorResponse('Unauthorized', 401, 'UNAUTHORIZED')
  const { signedTransaction } = await request.json()
  if (typeof signedTransaction !== 'string' || !signedTransaction) {
    return errorResponse('signedTransaction é obrigatório', 400, 'VALIDATION_ERROR')
  }
  if (!isAppStoreConfigured()) return errorResponse('App Store não configurada', 503, 'CONFIGURATION_ERROR')

  const result = await syncAppStorePurchase(signedTransaction, user.id)
  if (!result.ok) {
    return result.reason === 'other_user'
      ? errorResponse('Esta compra pertence a outra conta', 409, 'OTHER_USER')
      : errorResponse('Compra inválida', 400, 'INVALID_PURCHASE')
  }
  return NextResponse.json({ status: result.status, currentPeriodEnd: result.currentPeriodEnd })
}

export const POST = withErrorHandler(handler)
