// Compra pelo Google Play dentro do app. O servidor confirma tudo em /api/iap/validate-google-play.

async function validateOnServer(purchaseToken: string): Promise<boolean> {
  const res = await fetch('/api/iap/validate-google-play', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ purchaseToken }),
  })
  const data = await res.json()
  if (!res.ok) throw new Error(data.error || 'Não foi possível confirmar a compra')
  return data.status === 'active'
}

/** userId vai junto da compra para o servidor achar o dono mesmo se o app fechar no meio. */
export async function buySubscription(productId: string, userId: string): Promise<boolean> {
  const { getProducts, purchase } = await import('@choochmeque/tauri-plugin-iap-api')
  const { products } = await getProducts([productId], 'subs')
  const product = products.find((item) => item.productId === productId)
  if (!product) throw new Error('Plano indisponível na Google Play')
  const offerToken = product.subscriptionOfferDetails?.[0]?.offerToken
  const { purchaseToken } = await purchase(productId, 'subs', { offerToken, obfuscatedAccountId: userId })
  return validateOnServer(purchaseToken)
}

/** Recupera uma compra paga que não chegou ao servidor. */
export async function restoreSubscription(): Promise<boolean> {
  const { restorePurchases } = await import('@choochmeque/tauri-plugin-iap-api')
  const { purchases } = await restorePurchases('subs')
  for (const { purchaseToken } of purchases) {
    if (await validateOnServer(purchaseToken)) return true
  }
  return false
}
