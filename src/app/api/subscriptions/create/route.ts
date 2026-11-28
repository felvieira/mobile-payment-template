import { NextResponse } from 'next/server'
import { getStripe } from '@/lib/stripe'
import { auth } from '@/lib/auth'
import { z } from 'zod'

const createSubscriptionSchema = z.object({
  priceId: z.string(),
  customerName: z.string().optional(),
})

export async function POST(request: Request) {
  try {
    const session = await auth()
    if (!session?.user?.email) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const body = await request.json()
    const { priceId, customerName } = createSubscriptionSchema.parse(body)

    // Always derive the customer email from the authenticated session,
    // never trust the request body.
    const customerEmail = session.user.email

    // Create or get customer
    const customers = await getStripe().customers.list({
      email: customerEmail,
      limit: 1,
    })

    let customerId: string
    if (customers.data.length > 0) {
      customerId = customers.data[0].id
    } else {
      const customer = await getStripe().customers.create({
        email: customerEmail,
        name: customerName,
      })
      customerId = customer.id
    }

    // Create subscription
    const subscription = await getStripe().subscriptions.create({
      customer: customerId,
      items: [{ price: priceId }],
      payment_behavior: 'default_incomplete',
      payment_settings: {
        payment_method_types: ['card'],
        save_default_payment_method: 'on_subscription',
      },
      expand: ['latest_invoice.payment_intent'],
    })

    // Get payment intent
    const invoice = subscription.latest_invoice as any
    const paymentIntent = invoice?.payment_intent

    if (!paymentIntent?.client_secret) {
      throw new Error('Failed to create payment intent')
    }

    return NextResponse.json({
      subscriptionId: subscription.id,
      clientSecret: paymentIntent.client_secret,
      customerId,
    })
  } catch (error: any) {
    console.error('Error creating subscription:', error)
    return NextResponse.json(
      { error: error.message || 'Internal server error' },
      { status: 500 }
    )
  }
}
