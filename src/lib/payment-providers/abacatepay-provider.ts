// ============================================
// ABACATE PAY (PIX) PAYMENT PROVIDER
// ============================================

import { Order, Product } from '@/generated/prisma/client'
import { createPixCharge } from '@/lib/abacatepay'
import { getAbacateApiKey } from '@/lib/abacatepay-config'
import { IPaymentProvider, CustomerInfo } from './base'
import { PaymentProvider, PaymentMethod, PaymentResult } from '@/types'
import { PIX_EXPIRATION_MINUTES } from '@/constants'

export class AbacatePayProvider implements IPaymentProvider {
  readonly name: PaymentProvider = 'ABACATEPAY'
  readonly supportedMethods: PaymentMethod[] = ['PIX']

  isConfigured(): boolean {
    return !!getAbacateApiKey()
  }

  async createPayment(
    order: Order,
    product: Product | null,
    customerInfo: CustomerInfo
  ): Promise<PaymentResult> {
    const pix = await createPixCharge({
      amount: order.amount,
      expiresIn: PIX_EXPIRATION_MINUTES * 60,
      description: product ? `Pagamento: ${product.name}` : order.description || `Pagamento #${order.id.slice(0, 8)}`,
      externalId: order.id,
      customer: customerInfo,
    })

    return {
      success: true,
      orderId: order.id,
      provider: 'ABACATEPAY',
      method: 'PIX',
      amount: order.amount,
      currency: order.currency,
      brCode: pix.brCode,
      brCodeBase64: pix.brCodeBase64,
      pixId: pix.id,
      status: pix.status,
      expiresAt: pix.expiresAt,
    }
  }
}

/**
 * Singleton instance
 */
export const abacatePayProvider = new AbacatePayProvider()
