// ============================================
// MERCADO PAGO PAYMENT PROVIDER
// ============================================

import { Order, Product } from '@/generated/prisma/client'
import { IPaymentProvider, CustomerInfo } from './base'
import { PaymentProvider, PaymentMethod, PaymentResult } from '@/types'
import { centsToDecimal } from '@/utils'
import { createPreference } from '@/lib/mercadopago/checkout-pro'
import { getMPAccessToken } from '@/lib/mercadopago/config'

export class MercadoPagoProvider implements IPaymentProvider {
  readonly name: PaymentProvider = 'MERCADOPAGO'
  readonly supportedMethods: PaymentMethod[] = ['CREDIT_CARD', 'DEBIT_CARD', 'PIX', 'BOLETO']

  isConfigured(): boolean {
    try {
      getMPAccessToken()
      return true
    } catch {
      return false
    }
  }

  async createPayment(
    order: Order,
    product: Product | null,
    customerInfo: CustomerInfo
  ): Promise<PaymentResult> {
    const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000'

    const itemTitle = product?.name || (order.metadata as Record<string, unknown>)?.description as string || `Pagamento #${order.id.slice(0, 8)}`
    const itemDescription = product?.description || itemTitle
    const failureUrl = product
      ? `${baseUrl}/checkout/${product.id}?error=payment_failed`
      : `${baseUrl}/quick-checkout?error=payment_failed`

    const data = await createPreference({
      items: [
        {
          id: product?.id || order.id,
          title: itemTitle,
          description: itemDescription,
          quantity: 1,
          currency_id: order.currency,
          unit_price: centsToDecimal(order.amount),
        },
      ],
      payerEmail: customerInfo.email,
      payerName: customerInfo.name,
      externalReference: order.id,
      backUrls: {
        success: `${baseUrl}/success?orderId=${order.id}`,
        failure: failureUrl,
        pending: `${baseUrl}/success?orderId=${order.id}&status=pending`,
      },
      notificationUrl: `${baseUrl}/api/payments/mercadopago/webhook`,
    })

    return {
      success: true,
      orderId: order.id,
      provider: 'MERCADOPAGO',
      method: 'CREDIT_CARD',
      amount: order.amount,
      currency: order.currency,
      preferenceId: data.id,
      initPoint: data.init_point,
      sandboxInitPoint: data.sandbox_init_point,
    }
  }
}

/**
 * Singleton instance
 */
export const mercadoPagoProvider = new MercadoPagoProvider()
