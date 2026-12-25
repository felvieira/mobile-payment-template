export const secretAliases = {
  ABACATEPAY_API_KEY: 'ABACATE_PAY_PROD_API_KEY',
  ABACATE_PAY_API_KEY: 'ABACATE_PAY_PROD_API_KEY',
  ABACATEPAY_WEBHOOK_SECRET: 'ABACATE_PAY_WEBHOOK_SECRET',
  FIREBASE_ADMIN_SDK_JSON: 'FCM_SERVICE_ACCOUNT_JSON',
  FIREBASE_ADMIN_SA_JSON: 'FCM_SERVICE_ACCOUNT_JSON',
  FAL_AI_API_KEY: 'FAL_KEY',
  FAL_API_KEY: 'FAL_KEY',
  OPENAI_KEY: 'OPENAI_API_KEY',
  OPENROUTER_KEY: 'OPENROUTER_API_KEY',
  HF_CREDENTIALS: 'HIGGSFIELD_API_KEY',
  MERCADO_PAGO_ACCESS_TOKEN: 'MERCADOPAGO_PROD_ACCESS_TOKEN',
  MERCADO_PAGO_WEBHOOK_SECRET: 'MERCADOPAGO_WEBHOOK_SECRET',
}

const serviceAccounts = new Set([
  'PLAY_STORE_SERVICE_ACCOUNT_JSON', 'GOOGLE_PLAY_SERVICE_ACCOUNT_JSON', 'FCM_SERVICE_ACCOUNT_JSON',
])

function parseJson(value, label) {
  try { return JSON.parse(value) } catch { throw new Error(`JSON inválido: ${label}`) }
}

export function validateFirebaseConfig(value, packageName) {
  const config = parseJson(value, 'google-services.json')
  if (config?.type === 'service_account' || config?.private_key || !Array.isArray(config?.client) ||
      !config.client.some(client => client?.client_info?.android_client_info?.package_name === packageName)) {
    throw new Error('Use o google-services.json de cliente para o mesmo pacote Android')
  }
}

export function normalizeSecret(name, value) {
  const normalized = value.trim()
  if (!normalized || normalized === '***' || normalized.includes('{{') ||
      /^(your[_ -]|replace[_ -]|changeme|xxx+|example|placeholder)/i.test(normalized)) {
    throw new Error(`Valor ausente, mascarado ou de exemplo para ${name}`)
  }
  if (name === 'FIREBASE_GOOGLE_SERVICES_JSON') {
    const config = parseJson(normalized, name)
    if (!Array.isArray(config?.client) || config.private_key || config.type === 'service_account') {
      throw new Error('Configuração Firebase de cliente inválida')
    }
    return JSON.stringify(config)
  }
  if (!serviceAccounts.has(name)) return normalized
  const account = parseJson(normalized, name)
  if (account?.type !== 'service_account' || typeof account.client_email !== 'string' ||
      !account.client_email.includes('@') || typeof account.private_key !== 'string' ||
      !account.private_key.startsWith('-----BEGIN PRIVATE KEY-----')) {
    throw new Error(`Conta de serviço inválida para ${name}`)
  }
  return JSON.stringify(account)
}
