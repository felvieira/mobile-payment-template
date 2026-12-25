import { NextResponse } from 'next/server'
import { publicRun, refreshRun } from '@/lib/ai'
import { aiRoute } from '@/lib/ai/route'
import { errorResponse } from '@/lib/api-middleware'
import { prisma } from '@/lib/db'

export const GET = aiRoute<{ params: Promise<{ id: string }> }>(async (_req, userId, { params }) => {
  const run = await prisma.aiRun.findFirst({ where: { id: (await params).id, userId } })
  if (!run) return errorResponse('Pedido não encontrado', 404, 'NOT_FOUND')
  return NextResponse.json(await publicRun(await refreshRun(run)))
})
