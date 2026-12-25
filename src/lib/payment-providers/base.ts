// ============================================
// PAYMENT PROVIDER - BASE INTERFACE
// ============================================

import { Order, Product } from '@/generated/prisma/client'
import {
  PaymentProvider as ProviderType,
  PaymentMethod,
  PaymentResult,
} from '@/types'

/**
 * Base interface that all payment providers must implement.
 * This makes it easy to add new payment providers by implementing this interface.
 *
 * @example Adding a new provider:
 * ```typescript
 * export class PayPalProvider implements IPaymentProvider {
 *   readonly name = 'PAYPAL'
 *   readonly supportedMethods = ['CREDIT_CARD', 'DEBIT_CARD']
 *
 *   async createPayment(order, product, customerInfo) {
 *     // PayPal-specific implementation
 *   }
 * }
 *
 * // Then register it:
 * paymentProviderRegistry.register(new PayPalProvider())
 * ```
 */
export interface IPaymentProvider {
  /**
   * Provider identifier (matches PaymentProvider type)
   */
  readonly name: ProviderType

  /**
   * Payment methods supported by this provider
   */
  readonly supportedMethods: PaymentMethod[]

  /**
   * Check if the provider is properly configured
   */
  isConfigured(): boolean

  /**
   * Create a new payment with this provider.
   * Product may be null for quick payments (ad-hoc amount).
   */
  createPayment(
    order: Order,
    product: Product | null,
    customerInfo: CustomerInfo
  ): Promise<PaymentResult>
}

/**
 * Customer information for payment creation
 */
export interface CustomerInfo {
  email: string
  name?: string
  taxId?: string // CPF/CNPJ
  phone?: string
}
