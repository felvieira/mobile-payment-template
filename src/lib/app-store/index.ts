import {
  APIException,
  AppStoreServerAPIClient,
  Environment,
  SignedDataVerifier,
  Status,
  type JWSTransactionDecodedPayload,
} from '@apple/app-store-server-library'
import { prisma } from '@/lib/db'
import type { Prisma } from '@/generated/prisma/client'
import { recordCharge, type Plan } from '@/lib/subscriptions'
import { APP_CONFIG } from '../../../app.config'
import { APPLE_ROOT_CA_G3 } from './apple-root-ca'

type StoreEnvironment = Environment.PRODUCTION | Environment.SANDBOX

const PLANS: Record<string, Plan> = {
  [APP_CONFIG.iap.monthlyProductId]: 'monthly',
  [APP_CONFIG.iap.annualProductId]: 'annual',
}

const STATUS: Record<number, string> = {
  [Status.ACTIVE]: 'active',
  [Status.EXPIRED]: 'expired',
  [Status.BILLING_RETRY]: 'on_hold',
  [Status.BILLING_GRACE_PERIOD]: 'active',
  [Status.REVOKED]: 'canceled',
}

function requireEnv(name: string): string {
  const value = process.env[name]
  if (!value) throw new Error(`${name} não configurada`)
  return value
}

export function isAppStoreConfigured(): boolean {
  return ['APP_STORE_ISSUER_ID', 'APP_STORE_KEY_ID', 'APP_STORE_PRIVATE_KEY', 'APP_STORE_APP_ID'].every(
    (name) => !!process.env[name]
  )
}

const verifiers = new Map<StoreEnvironment, SignedDataVerifier>()
function verifierFor(environment: StoreEnvironment): SignedDataVerifier {
  let verifier = verifiers.get(environment)
  if (!verifier) {
    // A checagem de revogação fica desligada porque o estado é sempre relido na API da Apple.
    verifier = new SignedDataVerifier(
      [Buffer.from(APPLE_ROOT_CA_G3, 'base64')],
      false,
      environment,
      APP_CONFIG.packageName,
      Number(requireEnv('APP_STORE_APP_ID'))
    )
    verifiers.set(environment, verifier)
  }
  return verifier
}

const clients = new Map<StoreEnvironment, AppStoreServerAPIClient>()
function clientFor(environment: StoreEnvironment): AppStoreServerAPIClient {
  let client = clients.get(environment)
  if (!client) {
    client = new AppStoreServerAPIClient(
      requireEnv('APP_STORE_PRIVATE_KEY').replace(/\\n/g, '\n'),
      requireEnv('APP_STORE_KEY_ID'),
      requireEnv('APP_STORE_ISSUER_ID'),
      APP_CONFIG.packageName,
      environment
    )
    clients.set(environment, client)
  }
  return client
}

/**
 * Lê o ambiente antes de verificar, só para escolher o verificador.
 * Xcode e LocalTesting são recusados: a biblioteca não confere a assinatura deles.
 * Sandbox é aceito porque a revisão da Apple e o TestFlight compram nesse ambiente.
 */
function environmentOf(jws: string): StoreEnvironment | null {
  try {
    const payload = JSON.parse(Buffer.from(jws.split('.')[1], 'base64url').toString('utf8'))
    const environment = payload.environment ?? payload.data?.environment ?? payload.summary?.environment
    return environment === Environment.PRODUCTION || environment === Environment.SANDBOX ? environment : null
  } catch {
    return null
  }
}

export type AppStoreSyncResult =
  | { ok: true; status: string; currentPeriodEnd: Date | null }
  | { ok: false; reason: 'invalid' | 'not_found' | 'unknown_product' | 'unknown_user' | 'other_user' }

/** Confere a compra enviada pelo app e grava o estado atual da assinatura. */
export async function syncAppStorePurchase(signedTransaction: string, userId: string): Promise<AppStoreSyncResult> {
  const environment = environmentOf(signedTransaction)
  if (!environment) return { ok: false, reason: 'invalid' }
  const transaction = await verifierFor(environment)
    .verifyAndDecodeTransaction(signedTransaction)
    .catch(() => null)
  if (!transaction?.originalTransactionId) return { ok: false, reason: 'invalid' }
  return syncAppStoreSubscription(transaction.originalTransactionId, environment, userId)
}

/** Copia para o banco o estado da assinatura na App Store. */
export async function syncAppStoreSubscription(
  originalTransactionId: string,
  environment: StoreEnvironment,
  userId?: string
): Promise<AppStoreSyncResult> {
  const response = await clientFor(environment)
    .getAllSubscriptionStatuses(originalTransactionId)
    .catch((error) => {
      if (error instanceof APIException && error.httpStatusCode === 404) return null
      throw error
    })
  const item = response?.data
    ?.flatMap((group) => group.lastTransactions ?? [])
    .find((last) => last.originalTransactionId === originalTransactionId)
  if (!item?.signedTransactionInfo || !item.signedRenewalInfo) return { ok: false, reason: 'not_found' }

  const verifier = verifierFor(environment)
  const transaction = await verifier.verifyAndDecodeTransaction(item.signedTransactionInfo)
  const renewal = await verifier.verifyAndDecodeRenewalInfo(item.signedRenewalInfo)
  const planId = PLANS[transaction.productId ?? '']
  if (!planId) return { ok: false, reason: 'unknown_product' }

  const key = {
    provider_providerSubId: { provider: 'APP_STORE' as const, providerSubId: originalTransactionId },
  }
  const existing = await prisma.subscription.findUnique({ where: key })
  const buyer = transaction.appAccountToken
    ? await prisma.user.findUnique({ where: { appAccountToken: transaction.appAccountToken } })
    : null
  const ownerId = existing?.userId ?? buyer?.id ?? userId
  if (userId && ownerId !== userId) return { ok: false, reason: 'other_user' }
  const user = ownerId ? await prisma.user.findUnique({ where: { id: ownerId } }) : null
  if (!user) return { ok: false, reason: 'unknown_user' }

  const inGrace = item.status === Status.BILLING_GRACE_PERIOD
  const end = (inGrace && renewal.gracePeriodExpiresDate) || transaction.expiresDate
  const currentPeriodEnd = end ? new Date(end) : null
  const data = {
    status: STATUS[Number(item.status)] ?? 'unknown',
    planId,
    productId: transaction.productId,
    platform: 'app_store',
    source: 'app',
    currentPeriodStart: transaction.purchaseDate ? new Date(transaction.purchaseDate) : null,
    currentPeriodEnd,
    cancelAtPeriodEnd: renewal.autoRenewStatus !== 1,
    rawPayload: { environment, transaction, renewal } as unknown as Prisma.InputJsonValue,
  }
  await prisma.subscription.upsert({
    where: key,
    create: {
      userId: user.id,
      customerEmail: user.email,
      provider: 'APP_STORE',
      providerSubId: originalTransactionId,
      ...data,
    },
    update: data,
  })
  await recordAppStoreCharge(transaction, user.id)
  return { ok: true, status: data.status, currentPeriodEnd }
}

async function recordAppStoreCharge(transaction: JWSTransactionDecodedPayload, userId?: string | null) {
  // A Apple informa o preço em milésimos.
  const amount = Math.round((transaction.price ?? 0) / 10)
  if (!transaction.transactionId || !transaction.currency || amount <= 0) return
  await recordCharge({
    provider: 'APP_STORE',
    externalId: transaction.transactionId,
    userId,
    amount,
    currency: transaction.currency,
    occurredAt: new Date(transaction.purchaseDate ?? Date.now()),
    refundedAmount: transaction.revocationDate
      ? Math.round((amount * (transaction.revocationPercentage ?? 100_000)) / 100_000)
      : 0,
  })
}

/** Relê uma cobrança para descobrir estornos cuja notificação se perdeu. */
export async function syncAppStoreCharge(transactionId: string, environment: StoreEnvironment, userId?: string | null) {
  const { signedTransactionInfo } = await clientFor(environment).getTransactionInfo(transactionId)
  if (!signedTransactionInfo) return
  await recordAppStoreCharge(await verifierFor(environment).verifyAndDecodeTransaction(signedTransactionInfo), userId)
}

/** Trata uma App Store Server Notification V2. Retorna false quando a assinatura não confere. */
export async function handleAppStoreNotification(signedPayload: string): Promise<boolean> {
  const environment = environmentOf(signedPayload)
  if (!environment) return false
  const verifier = verifierFor(environment)
  const notification = await verifier.verifyAndDecodeNotification(signedPayload).catch(() => null)
  if (!notification) return false

  const signed = notification.data?.signedTransactionInfo
  if (!signed) return true
  const transaction = await verifier.verifyAndDecodeTransaction(signed)
  if (!transaction.originalTransactionId) return true
  const result = await syncAppStoreSubscription(transaction.originalTransactionId, environment)
  // O estorno pode ser de um ciclo anterior ao atual.
  if (result.ok) {
    const row = await prisma.subscription.findUnique({
      where: {
        provider_providerSubId: { provider: 'APP_STORE', providerSubId: transaction.originalTransactionId },
      },
    })
    await recordAppStoreCharge(transaction, row?.userId)
  }
  return true
}

export function storedEnvironment(rawPayload: unknown): StoreEnvironment {
  return (rawPayload as { environment?: string } | null)?.environment === Environment.SANDBOX
    ? Environment.SANDBOX
    : Environment.PRODUCTION
}
