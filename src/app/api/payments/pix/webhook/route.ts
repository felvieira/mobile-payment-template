import { NextRequest, NextResponse } from 'next/server'
import { applyPixStatus, verifyAbacateWebhook } from '@/lib/abacatepay'

const EVENT_STATUS: Record<string, string> = {
  'transparent.completed': 'PAID',
  'transparent.refunded': 'REFUNDED',
  'transparent.lost': 'REFUNDED',
}

export async function POST(request: NextRequest) {
  const rawBody = await request.text()
  if (!verifyAbacateWebhook(request, rawBody)) {
    return NextResponse.json({ error: 'Não autorizado' }, { status: 401 })
  }

  try {
    const body = JSON.parse(rawBody)
    const status = EVENT_STATUS[body.event]
    const pixId = body.data?.transparent?.id
    if (status && pixId) await applyPixStatus(pixId, status, body)
    return NextResponse.json({ received: true })
  } catch (error) {
    console.error('Erro no webhook PIX:', error)
    return NextResponse.json({ error: 'Erro interno' }, { status: 500 })
  }
}
