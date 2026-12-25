import { initMercadoPago } from '@mercadopago/sdk-react'

let initializedKey: string | undefined

/** Inicia o SDK uma vez por chave. Precisa rodar antes de renderizar um Brick. */
export function ensureMercadoPago(publicKey: string): void {
  if (!publicKey || initializedKey === publicKey) return
  initMercadoPago(publicKey, { locale: 'pt-BR' })
  initializedKey = publicKey
}
