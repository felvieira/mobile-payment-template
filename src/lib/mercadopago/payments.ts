// src/lib/mercadopago/payments.ts
import { getMPAccessToken } from './config'

const MP_API = 'https://api.mercadopago.com'

export interface MPPayerDoc {
  type: 'CPF' | 'CNPJ'
  number: string
}

export interface MPPayer {
  email: string
  first_name?: string
  last_name?: string
  identification?: MPPayerDoc
}

// ─── Card ─────────────────────────────────────────────────────────────────────

export interface CreateCardPaymentParams {
  token: string
  installments: number
  paymentMethodId: string
  issuerId?: string
  amount: number         // BRL decimal (not cents)
  description: string
  externalReference: string
  payer: MPPayer
  statementDescriptor?: string
  notificationUrl?: string
}

export async function createCardPayment(params: CreateCardPaymentParams) {
  const accessToken = getMPAccessToken()

  const body: Record<string, unknown> = {
    transaction_amount: params.amount,
    token: params.token,
    description: params.description,
    installments: params.installments,
    payment_method_id: params.paymentMethodId,
    payer: params.payer,
    external_reference: params.externalReference,
    statement_descriptor: params.statementDescriptor || 'PAYMENTHUB',
  }
  if (params.issuerId) body.issuer_id = params.issuerId
  if (params.notificationUrl) body.notification_url = params.notificationUrl

  const res = await fetch(`${MP_API}/v1/payments`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      'X-Idempotency-Key': params.externalReference,
    },
    body: JSON.stringify(body),
  })

  if (!res.ok) {
    const err = await res.text()
    throw new Error(`MP Card payment error ${res.status}: ${err}`)
  }
  return res.json()
}

// ─── PIX ──────────────────────────────────────────────────────────────────────

export interface CreatePixPaymentParams {
  amount: number
  description: string
  externalReference: string
  payer: MPPayer
  expirationMinutes?: number
  notificationUrl?: string
}

export async function createPixPayment(params: CreatePixPaymentParams) {
  const accessToken = getMPAccessToken()

  const expirationDate = new Date()
  expirationDate.setMinutes(expirationDate.getMinutes() + (params.expirationMinutes || 30))

  const body: Record<string, unknown> = {
    transaction_amount: params.amount,
    description: params.description,
    payment_method_id: 'pix',
    payer: params.payer,
    external_reference: params.externalReference,
    date_of_expiration: expirationDate.toISOString(),
  }
  if (params.notificationUrl) body.notification_url = params.notificationUrl

  const res = await fetch(`${MP_API}/v1/payments`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      'X-Idempotency-Key': `pix-${params.externalReference}`,
    },
    body: JSON.stringify(body),
  })

  if (!res.ok) {
    const err = await res.text()
    throw new Error(`MP PIX error ${res.status}: ${err}`)
  }
  return res.json()
}

// ─── Boleto ───────────────────────────────────────────────────────────────────

export interface CreateBoletoPaymentParams {
  amount: number
  description: string
  externalReference: string
  payer: MPPayer
  daysUntilExpiration?: number
  notificationUrl?: string
}

export async function createBoletoPayment(params: CreateBoletoPaymentParams) {
  const accessToken = getMPAccessToken()

  const expirationDate = new Date()
  expirationDate.setDate(expirationDate.getDate() + (params.daysUntilExpiration || 3))

  const body: Record<string, unknown> = {
    transaction_amount: params.amount,
    description: params.description,
    payment_method_id: 'bolbradesco',
    payer: params.payer,
    external_reference: params.externalReference,
    date_of_expiration: expirationDate.toISOString(),
  }
  if (params.notificationUrl) body.notification_url = params.notificationUrl

  const res = await fetch(`${MP_API}/v1/payments`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      'X-Idempotency-Key': `boleto-${params.externalReference}`,
    },
    body: JSON.stringify(body),
  })

  if (!res.ok) {
    const err = await res.text()
    throw new Error(`MP Boleto error ${res.status}: ${err}`)
  }
  return res.json()
}

// ─── Get Payment ──────────────────────────────────────────────────────────────

export async function getMPPayment(paymentId: string) {
  const accessToken = getMPAccessToken()
  const res = await fetch(`${MP_API}/v1/payments/${paymentId}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  })
  if (!res.ok) throw new Error(`MP get payment error ${res.status}`)
  return res.json()
}
