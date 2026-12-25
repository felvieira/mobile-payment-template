import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { errorResponse, withErrorHandler } from '@/lib/api-middleware'
import { getSessionUser } from '@/lib/auth'
import { prisma } from '@/lib/db'

const schema = z.object({ token: z.string().min(20).max(4096) })

async function handler(request: NextRequest): Promise<NextResponse> {
  const user = await getSessionUser()
  if (!user) return errorResponse('Unauthorized', 401, 'UNAUTHORIZED')
  const { token } = schema.parse(await request.json())
  // Se outra pessoa entrar no mesmo aparelho, o token passa para ela.
  await prisma.deviceToken.upsert({
    where: { token },
    create: { token, userId: user.id },
    update: { userId: user.id },
  })
  return NextResponse.json({ success: true })
}

export const POST = withErrorHandler(handler)
