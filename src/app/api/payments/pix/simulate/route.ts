import { NextRequest, NextResponse } from 'next/server'
import { canSimulatePix, simulatePixPayment } from '@/lib/abacatepay'
import { withErrorHandler } from '@/lib/api-middleware'

async function handler(request: NextRequest): Promise<NextResponse> {
  if (!canSimulatePix()) {
    return NextResponse.json({ error: 'Simulação disponível apenas em desenvolvimento' }, { status: 403 })
  }
  const { pixId } = await request.json()
  if (!pixId) return NextResponse.json({ error: 'pixId é obrigatório' }, { status: 400 })
  await simulatePixPayment(pixId)
  return NextResponse.json({ success: true })
}

export const POST = withErrorHandler(handler)
