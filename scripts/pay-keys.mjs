// Confere as chaves de pagamento do ambiente sem criar cobranças. Nunca mostra valores.
import { createPrivateKey, sign } from 'node:crypto'
import { pathToFileURL } from 'node:url'
import { JWT } from 'google-auth-library'

const GUIDE = 'docs/ai/12-chaves-pagamento.md'

const missing = (name) => ({ text: `${name}: ausente. Veja ${GUIDE}` })
const ok = (name, detail) => ({ text: `${name}: válida${detail ? `, ${detail}` : ''}` })
const bad = (name, detail) => ({ text: `${name}: ${detail}`, failed: true })
const unknown = (name, status) => ({ text: `${name}: sem conclusão (HTTP ${status})` })

async function stripe(env, fetch) {
  const key = env.STRIPE_SECRET_KEY?.trim()
  const pk = env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY?.trim()
  if (!key) return [missing('STRIPE_SECRET_KEY')]
  const mode = /^(sk|rk)_live_/.test(key) ? 'PRODUÇÃO' : 'teste'
  const response = await fetch('https://api.stripe.com/v1/balance', { headers: { authorization: `Bearer ${key}` } })
  // 403 é chave restrita sem leitura de saldo: a autenticação passou.
  const secret =
    response.status === 401
      ? bad('STRIPE_SECRET_KEY', 'recusada')
      : response.ok || response.status === 403
        ? ok('STRIPE_SECRET_KEY', mode)
        : unknown('STRIPE_SECRET_KEY', response.status)
  if (!pk) return [secret, missing('NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY')]
  const pkMode = pk.startsWith('pk_live_') ? 'PRODUÇÃO' : 'teste'
  // Chaves longas trazem o ID da conta logo após o prefixo.
  const otherAccount = key.length > 100 && pk.length > 100 && key.slice(8, 24) !== pk.slice(8, 24)
  const publishable = !pk.startsWith('pk_')
    ? bad('NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY', 'não é uma chave publicável')
    : pkMode !== mode
      ? bad('NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY', `é de ${pkMode}, mas a secreta é de ${mode}`)
      : otherAccount
        ? bad('NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY', 'é de outra conta')
        : { text: `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY: ${pkMode}, combina com a secreta` }
  return [secret, publishable]
}

async function mercadopago(env, fetch) {
  const prod = env.MERCADOPAGO_ENV === 'prod'
  const tokenName = prod ? 'MERCADOPAGO_PROD_ACCESS_TOKEN' : 'MERCADOPAGO_QA_ACCESS_TOKEN'
  const pkName = `NEXT_PUBLIC_MERCADOPAGO_${prod ? 'PROD' : 'QA'}_PUBLIC_KEY`
  // Mesmos nomes antigos que src/lib/mercadopago/config.ts ainda aceita em QA.
  const token = (env[tokenName] || (!prod && env.MERCADOPAGO_ACCESS_TOKEN))?.trim()
  const pk = (env[pkName] || (!prod && env.NEXT_PUBLIC_MERCADOPAGO_PUBLIC_KEY))?.trim()
  const results = []
  if (!token) results.push(missing(tokenName))
  else {
    const response = await fetch('https://api.mercadopago.com/users/me', {
      headers: { authorization: `Bearer ${token}` },
    })
    if (response.status === 401 || response.status === 403) results.push(bad(tokenName, 'recusada'))
    else if (!response.ok) results.push(unknown(tokenName, response.status))
    else {
      const test = token.startsWith('TEST-') || (await response.json()).tags?.includes('test_user')
      if (!prod && !test) results.push(bad(tokenName, 'é de conta REAL, mas MERCADOPAGO_ENV não é prod'))
      else results.push(ok(tokenName, test ? 'teste' : 'PRODUÇÃO'))
    }
  }
  if (!pk) results.push(missing(pkName))
  else {
    const response = await fetch(`https://api.mercadopago.com/v1/payment_methods?public_key=${encodeURIComponent(pk)}`)
    if (response.ok) results.push(ok(pkName))
    else if ([400, 401, 403].includes(response.status)) results.push(bad(pkName, 'recusada'))
    else results.push(unknown(pkName, response.status))
  }
  return results
}

async function abacate(env, fetch) {
  const prod = env.ABACATE_PAY_ENV === 'prod'
  const name = prod ? 'ABACATE_PAY_PROD_API_KEY' : 'ABACATE_PAY_DEV_API_KEY'
  const key = env[name]?.trim()
  if (!key) return [missing(name)]
  if (!prod && key.startsWith('abc_prod_')) return [bad(name, 'é de PRODUÇÃO, mas ABACATE_PAY_ENV não é prod')]
  const response = await fetch('https://api.abacatepay.com/v2/stores/get', {
    headers: { authorization: `Bearer ${key}` },
  })
  const mode = prod ? 'PRODUÇÃO' : 'teste'
  if (response.ok) return [ok(name, mode)]
  if (response.status !== 401) return [unknown(name, response.status)]
  const error = String((await response.json().catch(() => ({}))).error ?? '')
  // A permissão é por rota: faltar STORE:READ não invalida a chave.
  if (/insufficient permissions/i.test(error)) return [ok(name, `${mode}, sem permissão STORE:READ`)]
  if (/version mismatch/i.test(error)) return [bad(name, 'é da API v1; crie uma chave v2')]
  return [bad(name, 'recusada')]
}

async function googlePlay(env, fetch, packageName, playToken) {
  const name = 'GOOGLE_PLAY_SERVICE_ACCOUNT_JSON'
  const json = env[name]?.trim()
  if (!json) return [missing(name)]
  let token
  try {
    token = await playToken(JSON.parse(json))
  } catch {
    return [bad(name, 'recusada ou JSON inválido')]
  }
  const response = await fetch(
    `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${packageName}/subscriptions`,
    { headers: { authorization: `Bearer ${token}` } },
  )
  if (response.ok) return [ok(name, `com acesso a ${packageName}`)]
  if ([401, 403, 404].includes(response.status)) return [bad(name, `autentica, mas não acessa ${packageName}`)]
  return [unknown(name, response.status)]
}

async function appStore(env, fetch, packageName) {
  const names = ['APP_STORE_ISSUER_ID', 'APP_STORE_KEY_ID', 'APP_STORE_PRIVATE_KEY']
  const absent = names.filter((name) => !env[name]?.trim())
  if (absent.length) return [missing(absent.join(', '))]
  const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url')
  const now = Math.floor(Date.now() / 1000)
  const body = `${encode({ alg: 'ES256', kid: env.APP_STORE_KEY_ID, typ: 'JWT' })}.${encode({
    iss: env.APP_STORE_ISSUER_ID,
    iat: now,
    exp: now + 300,
    aud: 'appstoreconnect-v1',
    bid: packageName,
  })}`
  let jwt
  try {
    const key = createPrivateKey(env.APP_STORE_PRIVATE_KEY.replace(/\\n/g, '\n'))
    jwt = `${body}.${sign('sha256', Buffer.from(body), { key, dsaEncoding: 'ieee-p1363' }).toString('base64url')}`
  } catch {
    return [bad('APP_STORE_PRIVATE_KEY', 'não é uma chave .p8 válida')]
  }
  // Transação inexistente: 401 é credencial recusada; 400 ou 404 significa que ela autenticou.
  const response = await fetch('https://api.storekit-sandbox.itunes.apple.com/inApps/v1/subscriptions/0', {
    headers: { authorization: `Bearer ${jwt}` },
  })
  if (response.status === 401) return [bad('APP_STORE_*', `recusadas para ${packageName}`)]
  if (response.ok || response.status === 400 || response.status === 404) return [ok('APP_STORE_*')]
  return [unknown('APP_STORE_*', response.status)]
}

async function googleToken({ client_email, private_key }) {
  const client = new JWT({
    email: client_email,
    key: private_key,
    scopes: ['https://www.googleapis.com/auth/androidpublisher'],
  })
  return (await client.getAccessToken()).token
}

export async function checkPaymentKeys(env, { fetch = globalThis.fetch, packageName, playToken = googleToken }) {
  const timed = (url, init) => fetch(url, { ...init, signal: AbortSignal.timeout(15_000) })
  const checks = [
    ['Stripe', stripe(env, timed)],
    ['Mercado Pago', mercadopago(env, timed)],
    ['AbacatePay', abacate(env, timed)],
    ['Google Play', googlePlay(env, timed, packageName, playToken)],
    ['App Store', appStore(env, timed, packageName)],
  ]
  const results = await Promise.all(
    checks.map(([provider, check]) =>
      check.catch((error) => [{ text: `${provider}: sem conclusão (${error.name})` }]),
    ),
  )
  return results.flat()
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { APP_CONFIG } = await import('../app.config.ts')
  const results = await checkPaymentKeys(process.env, { packageName: APP_CONFIG.packageName })
  for (const { text } of results) console.log(text)
  if (results.some((result) => result.failed)) process.exitCode = 1
}
