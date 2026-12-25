import { NextRequest, NextResponse } from 'next/server'
import { APP_CONFIG } from '../../../app.config'
import { consumeQuota } from '@/lib/access'
import { errorResponse, withErrorHandler } from '@/lib/api-middleware'
import { getSessionUser } from '@/lib/auth'
import { checkRateLimit } from '@/lib/rate-limit'
import { AiError } from './client'

const STATUS = { quota: 402, rate_limit: 429, rejected: 422, not_configured: 503, auth: 502, credits: 502, unavailable: 502 }

/** Toda rota de IA exige login, porque cada chamada custa dinheiro. */
export function aiRoute<C = unknown>(handler: (req: NextRequest, userId: string, context: C) => Promise<Response>) {
  return withErrorHandler<unknown, C>(async (req, context) => {
    const user = await getSessionUser()
    if (!user) return errorResponse('Entre na sua conta para usar a IA.', 401, 'UNAUTHORIZED')
    try {
      return (await handler(req, user.id, context)) as NextResponse
    } catch (error) {
      if (!(error instanceof AiError)) throw error
      console.error('[IA]', error.code, error.cause ?? '')
      return errorResponse(error.message, STATUS[error.code], error.code.toUpperCase())
    }
  })
}

/** Limite por minuto e cota mensal do plano, nesta ordem. */
export async function spend(req: NextRequest, userId: string, feature: keyof typeof APP_CONFIG.ai.plans.free) {
  const { allowed } = await checkRateLimit(req, { limit: 20, windowSeconds: 60, keyPrefix: 'ai' })
  if (!allowed) throw new AiError('rate_limit')
  if (!(await consumeQuota(userId, feature, APP_CONFIG.ai.plans)).allowed) throw new AiError('quota')
}
