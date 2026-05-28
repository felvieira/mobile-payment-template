// src/lib/mercadopago/checkout-pro.ts
import { getMPAccessToken } from './config'

const MP_API = 'https://api.mercadopago.com'

export interface PreferenceItem {
  id: string
  title: string
  description?: string
  quantity: number
  unit_price: number // BRL decimal, not cents
  currency_id?: string
  category_id?: string
}

export interface CreatePreferenceParams {
  items: PreferenceItem[]
  externalReference: string
  payerEmail?: string
  payerName?: string
  backUrls: { success: string; failure: string; pending: string }
  notificationUrl: string
  installments?: number
  statementDescriptor?: string
}

export interface PreferenceResult {
  id: string
  init_point: string
  sandbox_init_point: string
}

export async function createPreference(
  params: CreatePreferenceParams
): Promise<PreferenceResult> {
  const accessToken = getMPAccessToken()

  const body: Record<string, unknown> = {
    items: params.items.map((item) => ({
      ...item,
      currency_id: item.currency_id || 'BRL',
      category_id: item.category_id || 'services',
    })),
    external_reference: params.externalReference,
    back_urls: params.backUrls,
    notification_url: params.notificationUrl,
    payment_methods: { installments: params.installments || 12 },
    statement_descriptor: params.statementDescriptor || 'PAYMENTHUB',
  }

  // auto_return only works with public URLs (not localhost)
  if (!params.backUrls.success.includes('localhost')) {
    body.auto_return = 'approved'
  }

  if (params.payerEmail) {
    body.payer = {
      email: params.payerEmail,
      ...(params.payerName && { name: params.payerName }),
    }
  }

  const res = await fetch(`${MP_API}/checkout/preferences`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  })

  if (!res.ok) {
    const err = await res.text()
    throw new Error(`MP Checkout Pro error ${res.status}: ${err}`)
  }

  return res.json()
}
