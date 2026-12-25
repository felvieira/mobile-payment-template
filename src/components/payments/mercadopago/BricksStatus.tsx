'use client'
import { StatusScreen } from '@mercadopago/sdk-react'
import { ensureMercadoPago } from './init'

interface Props {
  publicKey: string
  paymentId: string
  onReady?: () => void
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  onError?: (err: any) => void
}

export function BricksStatus({ publicKey, paymentId, onReady, onError }: Props) {
  ensureMercadoPago(publicKey)

  return (
    <StatusScreen
      initialization={{ paymentId }}
      onReady={onReady}
      onError={onError}
    />
  )
}
