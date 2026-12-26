import assert from 'node:assert/strict'
import { generateKeyPairSync } from 'node:crypto'
import test from 'node:test'
import { checkPaymentKeys } from './pay-keys.mjs'

const reply = (status, body = {}) => new Response(JSON.stringify(body), { status })
const run = async (env, routes, playToken) => {
  const results = await checkPaymentKeys(env, {
    packageName: 'com.teste.app',
    playToken,
    fetch: async (url) => {
      const route = Object.entries(routes).find(([part]) => url.includes(part))
      assert.ok(route, `chamada inesperada: ${new URL(url).host}`)
      return route[1]
    },
  })
  return {
    text: results.map((result) => result.text).join('\n'),
    failed: results.filter((result) => result.failed).length,
  }
}

test('ambiente vazio só avisa, sem chamar provedores nem falhar', async () => {
  const { text, failed } = await run({}, {})
  assert.equal(failed, 0)
  assert.match(text, /STRIPE_SECRET_KEY: ausente/)
  assert.match(text, /APP_STORE_ISSUER_ID, APP_STORE_KEY_ID, APP_STORE_PRIVATE_KEY: ausente/)
})

test('acusa chave real em ambiente de teste, sem mostrar valores', async () => {
  const env = {
    STRIPE_SECRET_KEY: 'sk_test_segredo',
    NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY: 'pk_live_publica',
    MERCADOPAGO_QA_ACCESS_TOKEN: 'APP_USR-segredo',
    NEXT_PUBLIC_MERCADOPAGO_QA_PUBLIC_KEY: 'APP_USR-publica',
    ABACATE_PAY_DEV_API_KEY: 'abc_prod_segredo',
  }
  const { text, failed } = await run(env, {
    'api.stripe.com': reply(200),
    'users/me': reply(200, { tags: ['normal'] }),
    payment_methods: reply(200),
  })
  assert.equal(failed, 3)
  assert.match(text, /é de PRODUÇÃO, mas a secreta é de teste/)
  assert.match(text, /é de conta REAL/)
  assert.match(text, /é de PRODUÇÃO, mas ABACATE_PAY_ENV/)
  assert.doesNotMatch(text, /segredo|publica\b/)
})

test('AbacatePay separa falta de permissão de chave morta', async () => {
  const check = (error) =>
    run({ ABACATE_PAY_DEV_API_KEY: 'abc_dev_x' }, { abacatepay: reply(401, { error }) })
  assert.equal((await check('Insufficient permissions')).failed, 0)
  assert.equal((await check('API key version mismatch')).failed, 1)
  assert.equal((await check('Invalid or inactive API key')).failed, 1)
})

test('Play e App Store: acesso ao app e credencial recusada', async () => {
  const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' })
  const env = {
    GOOGLE_PLAY_SERVICE_ACCOUNT_JSON: '{"client_email":"a@b","private_key":"k"}',
    APP_STORE_ISSUER_ID: 'i',
    APP_STORE_KEY_ID: 'k',
    APP_STORE_PRIVATE_KEY: privateKey.export({ type: 'pkcs8', format: 'pem' }).replaceAll('\n', '\\n'),
  }
  const good = await run(env, { androidpublisher: reply(200), storekit: reply(404) }, async () => 't')
  assert.equal(good.failed, 0)
  const refused = await run(env, { androidpublisher: reply(403), storekit: reply(401) }, async () => 't')
  assert.equal(refused.failed, 2)
})
