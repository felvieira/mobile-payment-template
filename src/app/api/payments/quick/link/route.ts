import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { errorResponse, withErrorHandler } from '@/lib/api-middleware'
import { getSessionUser } from '@/lib/auth'
import { isAdmin } from '@/lib/auth/admin'
import { signQuickPayment } from '@/lib/crypto-utils'

const schema = z.object({
  amount: z.number().int().positive(),
  description: z.string().min(1).max(500),
  email: z.string().optional(),
})

async function handler(request: NextRequest): Promise<NextResponse> {
  if (!isAdmin((await getSessionUser())?.email)) return errorResponse('Forbidden', 403, 'FORBIDDEN')
  const { amount, description, email } = schema.parse(await request.json())
  const params = new URLSearchParams({
    amount: (amount / 100).toFixed(2),
    description,
    ...(email && { email }),
    sig: signQuickPayment(amount, description),
  })
  return NextResponse.json({ path: `/quick-checkout?${params}` })
}

export const POST = withErrorHandler(handler)
