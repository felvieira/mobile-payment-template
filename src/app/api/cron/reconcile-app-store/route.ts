import { NextRequest, NextResponse } from 'next/server'
import { storedEnvironment, syncAppStoreCharge, syncAppStoreSubscription } from '@/lib/app-store'
import { isAuthorizedCron } from '@/lib/crypto-utils'
import { prisma } from '@/lib/db'

const DAY = 24 * 60 * 60 * 1000

/** Rede de segurança diária para notificações perdidas da App Store. */
export async function POST(request: NextRequest) {
  if (!isAuthorizedCron(request)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const rows = await prisma.subscription.findMany({
    where: { provider: 'APP_STORE', currentPeriodEnd: { gt: new Date(Date.now() - 60 * DAY) } },
    orderBy: { updatedAt: 'asc' },
    take: 500,
  })
  let changed = 0
  let errored = 0
  let charges = 0
  for (const row of rows) {
    const environment = storedEnvironment(row.rawPayload)
    try {
      const result = await syncAppStoreSubscription(row.providerSubId, environment)
      if (!result.ok) throw new Error(result.reason)
      if (result.status !== row.status) changed++
      const recent = await prisma.ledgerEntry.findMany({
        where: { provider: 'APP_STORE', userId: row.userId, occurredAt: { gt: new Date(Date.now() - 35 * DAY) } },
      })
      for (const charge of recent) await syncAppStoreCharge(charge.externalId, environment, charge.userId)
      charges += recent.length
    } catch (error) {
      errored++
      console.error(`[Reconcile App Store] ${row.id}:`, error)
    }
  }
  return NextResponse.json({ checked: rows.length, changed, charges, errored })
}
