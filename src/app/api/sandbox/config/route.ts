import { NextResponse } from 'next/server'
import { auth } from '@/lib/auth'
import { isAdmin } from '@/lib/auth/admin'

export async function GET() {
  // In production this endpoint leaks provider configuration, so it is
  // restricted to admins; everyone else gets a 404. In dev it stays open
  // since it is a sandbox helper.
  if (process.env.NODE_ENV === 'production') {
    const session = await auth()
    if (!isAdmin(session?.user?.email)) {
      return NextResponse.json({ error: 'Not found' }, { status: 404 })
    }
  }

  return NextResponse.json({
    mercadopago: {
      configured: !!(
        process.env.MERCADOPAGO_QA_ACCESS_TOKEN ||
        process.env.MERCADOPAGO_ACCESS_TOKEN
      ),
      env: process.env.MERCADOPAGO_ENV || 'qa',
    },
    stripe: {
      configured: !!process.env.STRIPE_SECRET_KEY,
      env: process.env.STRIPE_SECRET_KEY?.startsWith('sk_test_') ? 'test' : 'live',
    },
    abacate: {
      configured: !!(
        process.env.ABACATE_PAY_DEV_API_KEY ||
        process.env.ABACATE_PAY_PROD_API_KEY
      ),
      env: process.env.ABACATE_PAY_ENV || 'dev',
    },
    ai: {
      configured: !!process.env.OPENROUTER_API_KEY || !!process.env.AI_LOCAL_BASE_URL,
      env: process.env.OPENROUTER_API_KEY ? 'live' : 'local',
    },
    googlePlay: {
      configured: !!process.env.GOOGLE_PLAY_SERVICE_ACCOUNT_JSON,
      env: 'tauri-only',
    },
  })
}
