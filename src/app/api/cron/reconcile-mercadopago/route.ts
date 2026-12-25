import { NextRequest, NextResponse } from 'next/server'
import { isAuthorizedCron } from '@/lib/crypto-utils'
import { prisma } from '@/lib/db'
import { listMPCharges, syncMPCharge, syncMPSubscription } from '@/lib/mercadopago/subscriptions'

/** Rede de segurança diária para notificações perdidas de assinatura do Mercado Pago. */
export async function POST(request: NextRequest) {
  if (!isAuthorizedCron(request)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const rows = await prisma.subscription.findMany({
    where: { provider: 'MERCADOPAGO', status: { not: 'canceled' } },
    orderBy: { updatedAt: 'asc' },
    take: 500,
  })
  let charges = 0
  let errored = 0
  for (const row of rows) {
    try {
      await syncMPSubscription(row.providerSubId)
      for (const charge of await listMPCharges(row.providerSubId)) {
        await syncMPCharge(charge)
        charges++
      }
    } catch (error) {
      errored++
      console.error(`[Reconcile Mercado Pago] ${row.id}:`, error)
    }
  }
  return NextResponse.json({ checked: rows.length, charges, errored })
}
