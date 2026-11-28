import Stripe from 'stripe'

let stripe: Stripe | undefined

export function getStripe(): Stripe {
  if (!stripe) {
    const key = process.env.STRIPE_SECRET_KEY
    if (!key) throw new Error('STRIPE_SECRET_KEY não configurada')
    stripe = new Stripe(key, { apiVersion: '2025-11-17.clover', typescript: true })
  }
  return stripe
}

export function formatAmountForStripe(amount: number): number {
  return Math.round(amount)
}

export function formatAmountFromStripe(amount: number): number {
  return amount / 100
}
