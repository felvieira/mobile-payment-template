'use client'
import { Payment } from '@mercadopago/sdk-react'
import { ensureMercadoPago } from './init'

interface Props {
  publicKey: string
  preferenceId: string
  amount: number
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  onSubmit?: (param: any) => Promise<void>
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  onError?: (err: any) => void
  onReady?: () => void
}

export function BricksPayment({ publicKey, preferenceId, amount, onSubmit, onError, onReady }: Props) {
  ensureMercadoPago(publicKey)

  return (
    <Payment
      initialization={{ amount, preferenceId }}
      customization={{
        paymentMethods: {
          ticket: 'all',
          bankTransfer: 'all',
          creditCard: 'all',
          debitCard: 'all',
          mercadoPago: 'all',
        },
      } as Parameters<typeof Payment>[0]['customization']}
      onSubmit={onSubmit ?? (async () => {})}
      onError={onError}
      onReady={onReady}
    />
  )
}
