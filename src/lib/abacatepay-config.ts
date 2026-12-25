export function getAbacateEnv(): 'dev' | 'prod' {
  return process.env.ABACATE_PAY_ENV === 'prod' ? 'prod' : 'dev'
}

export function getAbacateApiKey(): string | undefined {
  return getAbacateEnv() === 'prod'
    ? process.env.ABACATE_PAY_PROD_API_KEY
    : process.env.ABACATE_PAY_DEV_API_KEY
}

export function requireAbacateApiKey(): string {
  const key = getAbacateApiKey()
  if (!key) throw new Error('Chave AbacatePay ausente para o ambiente configurado')
  return key
}
