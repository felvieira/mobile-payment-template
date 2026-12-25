// src/lib/mercadopago/webhooks.ts
import crypto from 'crypto'

/**
 * Validate Mercado Pago webhook signature.
 *
 * MP sends header x-signature with format: ts=<timestamp>,v1=<hash>
 * The manifest is built as: id:<dataId>;request-id:<xRequestId>;ts:<ts>;
 *
 * @see https://www.mercadopago.com.br/developers/pt/docs/your-integrations/notifications/webhooks
 */
export function validateMPWebhookSignature(
  xSignature: string,
  xRequestId: string,
  dataId: string,
  secret: string
): boolean {
  const parts = xSignature.split(',')
  const ts = parts.find((p) => p.startsWith('ts='))?.split('=')[1]
  const hash = parts.find((p) => p.startsWith('v1='))?.split('=')[1]
  if (!ts || !hash) return false

  // O Mercado Pago assina o ID em minúsculas.
  const manifest = `id:${dataId.toLowerCase()};request-id:${xRequestId};ts:${ts};`
  const calculated = crypto
    .createHmac('sha256', secret)
    .update(manifest)
    .digest('hex')

  try {
    return crypto.timingSafeEqual(Buffer.from(calculated), Buffer.from(hash))
  } catch {
    return false
  }
}
