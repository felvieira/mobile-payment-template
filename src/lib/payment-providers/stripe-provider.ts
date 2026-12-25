// ============================================
// STRIPE PAYMENT PROVIDER
// ============================================

import { Order, Product } from '@/generated/prisma/client'
import { IPaymentProvider, CustomerInfo } from './base'
import { PaymentProvider, PaymentMethod, PaymentResult } from '@/types'
import { getStripe } from '@/lib/stripe'

export class StripeProvider implements IPaymentProvider {
  readonly name: PaymentProvider = 'STRIPE'
  readonly supportedMethods: PaymentMethod[] = ['CREDIT_CARD', 'DEBIT_CARD']

  isConfigured(): boolean {
    return !!process.env.STRIPE_SECRET_KEY
  }

  async createPayment(
    order: Order,
    product: Product | null,
    customerInfo: CustomerInfo
  ): Promise<PaymentResult> {
    const description = product
      ? `Pagamento: ${product.name}`
      : (order.metadata as Record<string, unknown>)?.description as string || `Pagamento #${order.id.slice(0, 8)}`

    const paymentIntent = await getStripe().paymentIntents.create({
      amount: order.amount,
      currency: order.currency.toLowerCase(),
      metadata: {
        orderId: order.id,
        ...(product ? { productId: product.id, productName: product.name } : {}),
        customerEmail: customerInfo.email,
      },
      receipt_email: customerInfo.email,
      description,
    })

    return {
      success: true,
      orderId: order.id,
      provider: 'STRIPE',
      method: 'CREDIT_CARD',
      amount: order.amount,
      currency: order.currency,
      clientSecret: paymentIntent.client_secret || undefined,
    }
  }
}

/**
 * Singleton instance
 */
export const stripeProvider = new StripeProvider()
