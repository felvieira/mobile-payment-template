import { NextRequest, NextResponse } from 'next/server'
import { refreshRun } from '@/lib/ai'
import { isAuthorizedCron } from '@/lib/crypto-utils'
import { prisma } from '@/lib/db'

/** Conclui gerações de quem fechou a tela. Rode a cada 5 minutos: há links que vencem em 30. */
export async function POST(request: NextRequest) {
  if (!isAuthorizedCron(request)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const runs = await prisma.aiRun.findMany({
    where: { status: { in: ['queued', 'processing'] } },
    orderBy: { createdAt: 'desc' },
    take: 200,
  })
  let finished = 0
  let errored = 0
  for (const run of runs) {
    try {
      if (['completed', 'failed'].includes((await refreshRun(run)).status)) finished++
    } catch (error) {
      errored++
      console.error(`[IA] conciliação de ${run.id}:`, error)
    }
  }
  return NextResponse.json({ checked: runs.length, finished, errored })
}
