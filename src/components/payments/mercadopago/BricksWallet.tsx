'use client'
import { Wallet } from '@mercadopago/sdk-react'
import { ensureMercadoPago } from './init'

interface Props {
  publicKey: string
  preferenceId: string
}

export function BricksWallet({ publicKey, preferenceId }: Props) {
  ensureMercadoPago(publicKey)

  return (
    <Wallet
      initialization={{ preferenceId, redirectMode: 'blank' }}
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      customization={{ texts: { valueProp: 'smart_option' } } as any}
    />
  )
}
