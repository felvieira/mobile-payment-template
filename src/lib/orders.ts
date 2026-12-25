import { prisma } from '@/lib/db'
import type { OrderStatus, Prisma } from '@/generated/prisma/client'

// Um PIX pode ser pago depois de expirar aqui, e um cartão pode passar na segunda tentativa.
const ALLOWED_FROM: Partial<Record<OrderStatus, OrderStatus[]>> = {
  PAID: ['PENDING', 'FAILED', 'EXPIRED'],
  FAILED: ['PENDING'],
  REFUNDED: ['PAID'],
}

/**
 * Único ponto que muda o status de um pedido a partir de um provedor.
 * Repetir a mesma notificação não altera nada. Retorna true quando houve mudança.
 */
export async function settleOrder(
  orderId: string,
  status: 'PAID' | 'FAILED' | 'REFUNDED',
  providerTxId: string,
  raw: unknown
): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    const { count } = await tx.order.updateMany({
      where: { id: orderId, status: { in: ALLOWED_FROM[status] } },
      data: {
        status,
        providerPaymentId: providerTxId,
        ...(status === 'PAID' && { paidAt: new Date() }),
      },
    })
    if (count === 0) return false

    const order = await tx.order.findUniqueOrThrow({ where: { id: orderId } })
    await tx.transaction.create({
      data: {
        orderId,
        provider: order.paymentProvider,
        providerTxId,
        status,
        amount: order.amount,
        rawResponse: raw as Prisma.InputJsonValue,
      },
    })
    return true
  })
}
