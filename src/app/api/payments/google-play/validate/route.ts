import { NextRequest, NextResponse } from 'next/server'
import { errorResponse, successResponse, withErrorHandler } from '@/lib/api-middleware'
import { getSessionUser } from '@/lib/auth'
import { isAdmin } from '@/lib/auth/admin'
import { inspectPlayPurchase } from '@/lib/google-play'
import { googlePlayValidationSchema } from '@/lib/validations'

/** Consulta de diagnóstico do painel admin. Não libera acesso. */
async function handler(request: NextRequest): Promise<NextResponse> {
  if (!isAdmin((await getSessionUser())?.email)) return errorResponse('Forbidden', 403, 'FORBIDDEN')
  const { productId, purchaseToken, isSubscription } = googlePlayValidationSchema.parse(await request.json())
  const purchase = await inspectPlayPurchase(productId, purchaseToken, isSubscription)
  return purchase ? successResponse(purchase) : errorResponse('Compra não encontrada', 404, 'NOT_FOUND')
}

export const POST = withErrorHandler(handler)
