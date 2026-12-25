import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { errorResponse, withErrorHandler } from '@/lib/api-middleware'
import { getSessionUser } from '@/lib/auth'
import { prisma } from '@/lib/db'

const field = z.string().max(200).nullish()
const schema = z.object({ utmSource: field, utmMedium: field, utmCampaign: field })

/** Guarda a campanha da instalação uma vez. O gclid fica de fora porque exige consentimento. */
async function handler(request: NextRequest): Promise<NextResponse> {
  const user = await getSessionUser()
  if (!user) return errorResponse('Unauthorized', 401, 'UNAUTHORIZED')
  const data = schema.parse(await request.json())
  await prisma.user.updateMany({ where: { id: user.id, utmSource: null }, data })
  return NextResponse.json({ success: true })
}

export const POST = withErrorHandler(handler)
