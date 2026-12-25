import crypto from 'crypto'
import { getAbacateEnv, requireAbacateApiKey } from '@/lib/abacatepay-config'
import { timingSafeEqualStr } from '@/lib/crypto-utils'
import { prisma } from '@/lib/db'
import { settleOrder } from '@/lib/orders'
import { planPriceCents, recordCharge } from '@/lib/subscriptions'
import { formatTaxId } from '@/utils/formatters'

// A v2 exige chave criada na v2. Chaves da v1 respondem 401 "API key version mismatch".
const API_URL = 'https://api.abacatepay.com/v2'

// Chave pública da AbacatePay, igual para todas as contas:
// https://docs.abacatepay.com/pages/notificacoes/seguranca
const SIGNATURE_PUBLIC_KEY =
  't9dXRhHHo3yDEj5pVDYz0frf7q6bMKyMRmxxCPIPp3RCplBfXRxqlC6ZpiWmOqj4L63qEaeUOtrCI8P0VMUgo6iIga2ri9ogaHFs0WIIywSMg0q7RmBfybe1E5XJcfC4IW3alNqym0tXoAKkzvfEjZxV6bE0oG2zJrNNYmUCKZyV0KZ3JS8Votf9EAWWYdiDkMkpbMdPggfh1EqHlVkMiTady6jOR3hyzGEHrIz2Ret0xHKMbiqkr9HS1JhNHDX9'

export interface PixCharge {
  id: string
  status: string
  brCode: string
  brCodeBase64: string
  expiresAt: string
}

async function api<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
  const response = await fetch(`${API_URL}${path}`, {
    method,
    headers: { Authorization: `Bearer ${requireAbacateApiKey()}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  })
  const result = await response.json().catch(() => null)
  if (!response.ok || !result?.data) {
    throw new Error(`AbacatePay ${response.status}: ${JSON.stringify(result?.error ?? null)}`)
  }
  return result.data as T
}

export function createPixCharge(input: {
  amount: number // em centavos
  description: string
  externalId?: string
  expiresIn: number // em segundos
  customer?: { name?: string; email: string; phone?: string; taxId?: string }
}): Promise<PixCharge> {
  const { customer, ...data } = input
  return api('POST', '/transparents/create', {
    method: 'PIX',
    data: {
      ...data,
      // O cadastro do cliente é opcional no PIX, mas precisa estar completo quando enviado.
      ...(customer?.name && customer.phone && customer.taxId && {
        customer: {
          name: customer.name,
          email: customer.email,
          cellphone: customer.phone,
          taxId: formatTaxId(customer.taxId),
        },
      }),
    },
  })
}

export function getPixCharge(id: string): Promise<Pick<PixCharge, 'id' | 'status' | 'expiresAt'>> {
  return api('GET', `/transparents/check?id=${encodeURIComponent(id)}`)
}

/** Simulação só existe com chave de teste e fora de produção. */
export function canSimulatePix(): boolean {
  return process.env.NODE_ENV !== 'production' && getAbacateEnv() === 'dev'
}

export async function simulatePixPayment(id: string): Promise<void> {
  await api('POST', `/transparents/simulate-payment?id=${encodeURIComponent(id)}`)
}

/** O segredo prova a origem; a assinatura prova que o corpo não mudou. Exige os dois. */
export function verifyAbacateWebhook(request: Request, rawBody: string): boolean {
  const expected = process.env.ABACATE_PAY_WEBHOOK_SECRET
  const received =
    request.headers.get('x-webhook-secret') ?? new URL(request.url).searchParams.get('webhookSecret')
  if (!expected || !received || !timingSafeEqualStr(received, expected)) return false
  const signature = crypto.createHmac('sha256', SIGNATURE_PUBLIC_KEY).update(rawBody).digest('base64')
  return timingSafeEqualStr(request.headers.get('x-webhook-signature') ?? '', signature)
}

/** Aplica o status de uma cobrança PIX ao pedido avulso ou à assinatura que a gerou. */
export async function applyPixStatus(pixId: string, status: string, raw: unknown): Promise<void> {
  const paid = status === 'PAID' || status === 'APPROVED'
  const refunded = status === 'REFUNDED'
  const expired = status === 'EXPIRED' || status === 'CANCELLED'

  const order = await prisma.order.findFirst({
    where: { paymentProvider: 'ABACATEPAY', providerPaymentId: pixId },
  })
  if (order) {
    if (paid) await settleOrder(order.id, 'PAID', pixId, raw)
    if (refunded) await settleOrder(order.id, 'REFUNDED', pixId, raw)
    if (expired) {
      await prisma.order.updateMany({ where: { id: order.id, status: 'PENDING' }, data: { status: 'EXPIRED' } })
    }
    return
  }

  const where = { provider: 'ABACATEPAY' as const, providerSubId: pixId }
  if (paid) {
    const start = new Date()
    const end = new Date(start)
    end.setFullYear(end.getFullYear() + 1)
    // A condição no status faz webhook e polling simultâneos ativarem uma vez só.
    const { count } = await prisma.subscription.updateMany({
      where: { ...where, status: { in: ['pending', 'expired'] } },
      data: { status: 'active', currentPeriodStart: start, currentPeriodEnd: end },
    })
    if (count === 0) return
  }
  if (paid || refunded) {
    const sub = await prisma.subscription.findFirst({ where })
    if (!sub) return
    const amount = planPriceCents('annual')
    await recordCharge({
      provider: 'ABACATEPAY',
      externalId: pixId,
      userId: sub.userId,
      amount,
      currency: 'BRL',
      occurredAt: new Date(),
      refundedAmount: refunded ? amount : 0,
    })
  }
  if (refunded) await prisma.subscription.updateMany({ where, data: { status: 'canceled' } })
  if (expired) {
    await prisma.subscription.updateMany({ where: { ...where, status: 'pending' }, data: { status: 'expired' } })
  }
}
