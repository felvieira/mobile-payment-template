import { NextRequest, NextResponse } from 'next/server'
import { isAuthorizedCron } from '@/lib/crypto-utils'
import { prisma } from '@/lib/db'
import { syncPlayOrder, syncPlaySubscription } from '@/lib/google-play'

const DAY = 24 * 60 * 60 * 1000

/** Rede de segurança diária para notificações RTDN perdidas e estornos. */
export async function POST(request: NextRequest) {
  if (!isAuthorizedCron(request)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const rows = await prisma.subscription.findMany({
    // Uma assinatura vencida há mais de 60 dias não volta com o mesmo token.
    where: {
      provider: 'GOOGLE_PLAY',
      OR: [{ currentPeriodEnd: null }, { currentPeriodEnd: { gt: new Date(Date.now() - 60 * DAY) } }],
    },
    orderBy: { updatedAt: 'asc' },
    take: 500,
  })
  let changed = 0
  let errored = 0
  for (const row of rows) {
    try {
      const result = await syncPlaySubscription(row.providerSubId)
      if (result.ok) {
        if (result.status !== row.status) changed++
      } else if (row.status === 'active' && row.currentPeriodEnd && row.currentPeriodEnd < new Date()) {
        await prisma.subscription.update({ where: { id: row.id }, data: { status: 'expired' } })
        changed++
      } else {
        // Google não achou uma compra ainda vigente: pode ser configuração errada, então não corta o acesso.
        errored++
        console.error(`[Reconcile Play] ${row.id}: ${result.reason}`)
      }
    } catch (error) {
      errored++
      console.error(`[Reconcile Play] ${row.id}:`, error)
    }
  }

  const charges = await prisma.ledgerEntry.findMany({
    where: { provider: 'GOOGLE_PLAY', occurredAt: { gt: new Date(Date.now() - 35 * DAY) } },
  })
  for (const charge of charges) {
    try {
      await syncPlayOrder(charge.externalId, charge.userId)
    } catch (error) {
      errored++
      console.error(`[Reconcile Play] pedido ${charge.externalId}:`, error)
    }
  }
  return NextResponse.json({ checked: rows.length, changed, charges: charges.length, errored })
}
