import { NextRequest, NextResponse } from 'next/server'
import { handleAppStoreNotification, isAppStoreConfigured } from '@/lib/app-store'

/** App Store Server Notifications V2. A autenticidade vem da assinatura da Apple. */
export async function POST(request: NextRequest) {
  if (!isAppStoreConfigured()) return NextResponse.json({ error: 'Webhook não configurado' }, { status: 500 })
  const body = await request.json().catch(() => null)
  if (typeof body?.signedPayload !== 'string') return NextResponse.json({ error: 'Corpo inválido' }, { status: 400 })
  try {
    const verified = await handleAppStoreNotification(body.signedPayload)
    return verified
      ? NextResponse.json({ received: true })
      : NextResponse.json({ error: 'Assinatura inválida' }, { status: 401 })
  } catch (error) {
    // 500 faz a Apple reenviar.
    console.error('[App Store] Falha na notificação:', error)
    return NextResponse.json({ error: 'processing failed' }, { status: 500 })
  }
}
