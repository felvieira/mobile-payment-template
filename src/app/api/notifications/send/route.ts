import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { withErrorHandler } from '@/lib/api-middleware'
import { timingSafeEqualStr } from '@/lib/crypto-utils'
import { sendPushToUser } from '@/lib/notifications/push'

const schema = z.object({
  userId: z.string().min(1),
  title: z.string().min(1).max(120),
  body: z.string().min(1).max(500),
  url: z.string().startsWith('/').optional(),
})

async function handler(req: NextRequest): Promise<NextResponse> {
  const adminToken = process.env.NOTIFICATIONS_ADMIN_TOKEN
  if (!adminToken) return NextResponse.json({ error: 'server misconfigured' }, { status: 500 })
  if (!timingSafeEqualStr(req.headers.get('authorization') ?? '', `Bearer ${adminToken}`)) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  }
  const { userId, ...message } = schema.parse(await req.json())
  return NextResponse.json({ sent: await sendPushToUser(userId, message) })
}

export const POST = withErrorHandler(handler)
