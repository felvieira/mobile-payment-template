import { NextRequest, NextResponse } from 'next/server'
import { timingSafeEqualStr } from '@/lib/crypto-utils'
import { prisma } from '@/lib/db'
import { syncPlayOrder, syncPlaySubscription } from '@/lib/google-play'
import { APP_CONFIG } from '../../../../../app.config'

interface Notification {
  packageName?: string
  subscriptionNotification?: { purchaseToken?: string }
  voidedPurchaseNotification?: { purchaseToken?: string; orderId?: string }
}

/**
 * Google Play Real-Time Developer Notifications, entregues por push do Pub/Sub em
 * /api/iap/google-play-rtdn?secret=<RTDN_WEBHOOK_SECRET>.
 * A notificação só avisa que algo mudou; o estado vem da API do Google.
 */
export async function POST(request: NextRequest) {
  const secret = process.env.RTDN_WEBHOOK_SECRET
  if (!secret) {
    console.error('[RTDN] RTDN_WEBHOOK_SECRET não configurado')
    return NextResponse.json({ error: 'Webhook não configurado' }, { status: 500 })
  }
  if (!timingSafeEqualStr(request.nextUrl.searchParams.get('secret') ?? '', secret)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  let notification: Notification
  try {
    const body = await request.json()
    notification = JSON.parse(Buffer.from(body.message.data, 'base64').toString('utf8'))
  } catch {
    // 200 porque reenviar um corpo ilegível não resolve.
    return NextResponse.json({ received: true, ignored: 'malformed' })
  }
  if (notification.packageName !== APP_CONFIG.packageName) {
    return NextResponse.json({ received: true, ignored: 'package' })
  }

  try {
    const { subscriptionNotification: sub, voidedPurchaseNotification: voided } = notification
    const purchaseToken = sub?.purchaseToken ?? voided?.purchaseToken
    if (!purchaseToken) return NextResponse.json({ received: true })
    const result = await syncPlaySubscription(purchaseToken)
    if (voided?.orderId) {
      const row = await prisma.subscription.findFirst({ where: { provider: 'GOOGLE_PLAY', purchaseToken } })
      if (row) await syncPlayOrder(voided.orderId, row.userId)
    }
    return NextResponse.json({ received: true, result })
  } catch (error) {
    // 500 faz o Pub/Sub entregar de novo.
    console.error('[RTDN] Falha ao processar:', error)
    return NextResponse.json({ error: 'processing failed' }, { status: 500 })
  }
}
