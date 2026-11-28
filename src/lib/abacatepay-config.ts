export function getAbacateEnv(): 'dev' | 'prod' {
  return process.env.ABACATE_PAY_ENV === 'prod' ? 'prod' : 'dev'
}

export function getAbacateApiKey() {
  const scoped = getAbacateEnv() === 'prod'
    ? process.env.ABACATE_PAY_PROD_API_KEY
    : process.env.ABACATE_PAY_DEV_API_KEY
  return scoped || process.env.ABACATEPAY_API_KEY || process.env.ABACATE_PAY_API_KEY
}

export function requireAbacateApiKey() {
  const key = getAbacateApiKey()
  if (!key) throw new Error('Chave AbacatePay ausente para o ambiente configurado')
  return key
}

export function getAbacateWebhookSecret() {
  return process.env.ABACATE_PAY_WEBHOOK_SECRET || process.env.ABACATEPAY_WEBHOOK_SECRET
}
