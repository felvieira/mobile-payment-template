'use client'
import { CardPayment } from '@mercadopago/sdk-react'
import { ensureMercadoPago } from './init'

interface Props {
  publicKey: string
  amount: number
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  onSubmit?: (formData: any) => Promise<void>
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  onError?: (err: any) => void
  onReady?: () => void
}

export function BricksCard({ publicKey, amount, onSubmit, onError, onReady }: Props) {
  ensureMercadoPago(publicKey)

  return (
    <CardPayment
      initialization={{ amount }}
      onSubmit={onSubmit ?? (async () => {})}
      onError={onError}
      onReady={onReady}
    />
  )
}
