// Compra pela loja dentro do app. O servidor confirma tudo com o Google ou a Apple.
import type { Purchase } from '@choochmeque/tauri-plugin-iap-api'

export type Store = 'android' | 'ios'
export interface StoreAccount { id: string; appAccountToken: string }

async function validateOnServer(store: Store, purchase: Purchase): Promise<boolean> {
  const [url, body] =
    store === 'android'
      ? ['/api/iap/validate-google-play', { purchaseToken: purchase.purchaseToken }]
      : ['/api/iap/validate-app-store', { signedTransaction: purchase.jwsRepresentation }]
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const data = await res.json()
  if (!res.ok) throw new Error(data.error || 'Não foi possível confirmar a compra')
  return data.status === 'active'
}

/** O ID da conta vai junto da compra para o servidor achar o dono mesmo se o app fechar no meio. */
export async function buySubscription(store: Store, productId: string, account: StoreAccount): Promise<boolean> {
  const { getProducts, purchase } = await import('@choochmeque/tauri-plugin-iap-api')
  const { products } = await getProducts([productId], 'subs')
  const product = products.find((item) => item.productId === productId)
  if (!product) throw new Error('Plano indisponível na loja')
  const result = await purchase(
    productId,
    'subs',
    store === 'android'
      ? { offerToken: product.subscriptionOfferDetails?.[0]?.offerToken, obfuscatedAccountId: account.id }
      : { appAccountToken: account.appAccountToken }
  )
  return validateOnServer(store, result)
}

/** Recupera uma compra paga que não chegou ao servidor. */
export async function restoreSubscription(store: Store): Promise<boolean> {
  const { restorePurchases } = await import('@choochmeque/tauri-plugin-iap-api')
  const { purchases } = await restorePurchases('subs')
  for (const purchase of purchases) {
    if (await validateOnServer(store, purchase)) return true
  }
  return false
}

/** Preço da loja, na moeda da conta. É o que a pessoa vai pagar de fato. */
export async function getStorePrices(productIds: string[]): Promise<Record<string, string>> {
  const { getProducts } = await import('@choochmeque/tauri-plugin-iap-api')
  const { products } = await getProducts(productIds, 'subs')
  return Object.fromEntries(
    products.flatMap((product) => {
      // A última fase é a recorrente; as anteriores são teste ou promoção.
      const price =
        product.subscriptionOfferDetails?.[0]?.pricingPhases.at(-1)?.formattedPrice ?? product.formattedPrice
      return price ? [[product.productId, price]] : []
    })
  )
}
