// Precisa de DATABASE_URL apontando para um banco descartável e de `npm run build` antes.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import crypto from 'node:crypto'
import http from 'node:http'
import { after, before, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import pg from 'pg'
import Stripe from 'stripe'

const APP_PORT = 3987
const MOCK_PORT = 3988
const BASE = `http://127.0.0.1:${APP_PORT}`
const PACKAGE = 'com.paymenthub.demo'
const ABACATE_KEY =
  't9dXRhHHo3yDEj5pVDYz0frf7q6bMKyMRmxxCPIPp3RCplBfXRxqlC6ZpiWmOqj4L63qEaeUOtrCI8P0VMUgo6iIga2ri9ogaHFs0WIIywSMg0q7RmBfybe1E5XJcfC4IW3alNqym0tXoAKkzvfEjZxV6bE0oG2zJrNNYmUCKZyV0KZ3JS8Votf9EAWWYdiDkMkpbMdPggfh1EqHlVkMiTady6jOR3hyzGEHrIz2Ret0xHKMbiqkr9HS1JhNHDX9'
const DAY = 86400

const google = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 })
const db = new pg.Client({ connectionString: process.env.DATABASE_URL })
const now = () => Math.floor(Date.now() / 1000)

/** Respostas dos provedores por "MÉTODO host/caminho". Uma função recebe o corpo enviado. */
const routes = new Map()
const calls = []
const mock = http.createServer(async (req, res) => {
  let body = ''
  for await (const chunk of req) body += chunk
  const { pathname, searchParams } = new URL(req.url, 'http://mock')
  const key = `${req.method} ${pathname.slice(1)}`
  calls.push({ key, body, searchParams })
  let reply = routes.get(key)
  if (typeof reply === 'function') reply = reply(body, searchParams)
  const { status = 200, json } = Number.isInteger(reply?.status) ? reply : { json: reply }
  if (reply === undefined) console.error('Rota sem resposta falsa:', key)
  res.writeHead(reply === undefined ? 501 : status, { 'content-type': 'application/json' })
  res.end(JSON.stringify(json ?? {}))
})

let app
before(async () => {
  assert.ok(process.env.DATABASE_URL, 'Defina DATABASE_URL')
  await db.connect()
  await db.query('TRUNCATE "User","Order","Transaction","Product","Subscription","LedgerEntry","RateLimit","IAPReceipt" CASCADE')
  await new Promise((resolve) => mock.listen(MOCK_PORT, '127.0.0.1', resolve))

  routes.set('GET www.googleapis.com/oauth2/v3/certs', {
    keys: [{ ...google.publicKey.export({ format: 'jwk' }), kid: 'k1', alg: 'RS256', use: 'sig' }],
  })
  routes.set('GET www.googleapis.com/oauth2/v1/certs', { k1: google.publicKey.export({ type: 'spki', format: 'pem' }) })
  routes.set('POST oauth2.googleapis.com/token', { access_token: 'token', expires_in: 3600, token_type: 'Bearer' })

  app = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-p', String(APP_PORT), '-H', '127.0.0.1'], {
    stdio: ['ignore', process.env.DEBUG ? 'inherit' : 'ignore', process.env.DEBUG ? 'inherit' : 'ignore'],
    env: {
      ...process.env,
      NODE_OPTIONS: `--import ${fileURLToPath(new URL('./redirect-providers.mjs', import.meta.url))}`,
      MOCK_PORT: String(MOCK_PORT),
      NEXTAUTH_URL: BASE,
      NEXTAUTH_SECRET: 'segredo-de-teste',
      NEXT_PUBLIC_SITE_URL: BASE,
      GOOGLE_CLIENT_ID: 'web-client',
      GOOGLE_CLIENT_SECRET: 'x',
      ADMIN_EMAILS: 'admin@teste.dev',
      CRON_SECRET: 'cron',
      STRIPE_SECRET_KEY: 'sk_test_x',
      STRIPE_WEBHOOK_SECRET: 'whsec_teste',
      STRIPE_AI_PRICE_ID: 'price_m',
      STRIPE_AI_ANNUAL_PRICE_ID: 'price_a',
      MERCADOPAGO_ENV: 'qa',
      MERCADOPAGO_QA_ACCESS_TOKEN: 'mp',
      NEXT_PUBLIC_MERCADOPAGO_QA_PUBLIC_KEY: 'mp',
      MERCADOPAGO_WEBHOOK_SECRET: 'mp-secret',
      ABACATE_PAY_ENV: 'dev',
      ABACATE_PAY_DEV_API_KEY: 'abc_dev',
      ABACATE_PAY_WEBHOOK_SECRET: 'pix-secret',
      RTDN_WEBHOOK_SECRET: 'rtdn',
      GOOGLE_PLAY_SERVICE_ACCOUNT_JSON: JSON.stringify({
        type: 'service_account',
        client_email: 'play@teste.iam.gserviceaccount.com',
        private_key: google.privateKey.export({ type: 'pkcs8', format: 'pem' }),
      }),
    },
  })
  for (let i = 0; i < 100; i++) {
    if (await fetch(`${BASE}/api/health`).then((r) => r.ok, () => false)) return
    await new Promise((resolve) => setTimeout(resolve, 200))
  }
  throw new Error('O app não subiu')
})

after(async () => {
  app?.kill()
  mock.close()
  await db.end()
})

function idToken(email, claims = {}) {
  const part = (value) => Buffer.from(JSON.stringify(value)).toString('base64url')
  const data = `${part({ alg: 'RS256', kid: 'k1' })}.${part({
    iss: 'https://accounts.google.com', aud: 'web-client', sub: email, email, email_verified: true,
    iat: now(), exp: now() + 3600, ...claims,
  })}`
  return `${data}.${crypto.sign('RSA-SHA256', Buffer.from(data), google.privateKey).toString('base64url')}`
}

const cookiesOf = (res) => res.headers.getSetCookie().map((cookie) => cookie.split(';')[0])

/** Entra pelo login nativo e devolve um cliente HTTP com a sessão e um IP próprio. */
async function login(email, claims) {
  const csrf = await fetch(`${BASE}/api/auth/csrf`)
  const { csrfToken } = await csrf.json()
  const res = await fetch(`${BASE}/api/auth/callback/google-native`, {
    method: 'POST',
    redirect: 'manual',
    headers: { cookie: cookiesOf(csrf).join('; ') },
    body: new URLSearchParams({ csrfToken, idToken: idToken(email, claims) }),
  })
  const cookie = cookiesOf(res).filter((value) => value.includes('session-token')).join('; ')
  const ip = `10.${crypto.randomInt(255)}.${crypto.randomInt(255)}.${crypto.randomInt(255)}`
  const call = (path, body, method = body === undefined ? 'GET' : 'POST') =>
    fetch(BASE + path, {
      method,
      redirect: 'manual',
      headers: { cookie, 'content-type': 'application/json', 'x-forwarded-for': ip },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
  const session = await call('/api/auth/session').then((r) => r.json())
  return { call, id: session?.user?.id, active: async () => (await (await call('/api/subscriptions/me')).json()).subscription }
}

const anonymous = (path, body, method = 'POST') =>
  fetch(BASE + path, { method, headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body) })

async function newOrder(provider, paymentId = null) {
  const id = `ord_${crypto.randomUUID()}`
  await db.query(
    `INSERT INTO "Order" (id,"customerEmail",amount,"paymentMethod","paymentProvider","providerPaymentId","updatedAt")
     VALUES ($1,'c@teste.dev',5000,'PIX',$2,$3,now())`, [id, provider, paymentId])
  return id
}
const orderStatus = async (id) => (await db.query('SELECT status FROM "Order" WHERE id=$1', [id])).rows[0].status
const txCount = async (id) => Number((await db.query('SELECT count(*) FROM "Transaction" WHERE "orderId"=$1', [id])).rows[0].count)
const ledger = async (externalId) =>
  (await db.query('SELECT amount,"refundedAmount","userId" FROM "LedgerEntry" WHERE "externalId"=$1', [externalId])).rows

function stripeEvent(type, object) {
  const payload = JSON.stringify({ id: `evt_${crypto.randomUUID()}`, object: 'event', type, data: { object } })
  const signature = Stripe.webhooks.generateTestHeaderString({ payload, secret: 'whsec_teste' })
  return fetch(`${BASE}/api/payments/stripe/webhook`, { method: 'POST', headers: { 'stripe-signature': signature }, body: payload })
}

function stripeSubscription(id, userId, extra = {}) {
  const sub = {
    id, object: 'subscription', status: 'active', customer: 'cus_1', cancel_at: null, cancel_at_period_end: false,
    metadata: { userId, plan: 'monthly' },
    items: { data: [{ current_period_start: now(), current_period_end: now() + 30 * DAY, price: { recurring: { interval: 'month' } } }] },
    ...extra,
  }
  routes.set(`GET api.stripe.com/v1/subscriptions/${id}`, sub)
  return sub
}

test('o ID do usuário é o mesmo a cada login e o token precisa ser deste app', async () => {
  const first = await login('Ana@teste.dev')
  const second = await login('ana@teste.dev')
  assert.ok(first.id)
  assert.equal(first.id, second.id)
  assert.equal((await login('x@teste.dev', { aud: 'outro-app' })).id, undefined)
  assert.equal((await login('y@teste.dev', { email_verified: false })).id, undefined)
})

test('só admin altera ou apaga produtos', async () => {
  const admin = await login('admin@teste.dev')
  const created = await admin.call('/api/products', { name: 'Curso', price: 5000 })
  const { id } = await created.json()
  assert.equal((await anonymous(`/api/products/${id}`, { price: 1 }, 'PUT')).status, 403)
  assert.equal((await anonymous(`/api/products/${id}`, undefined, 'DELETE')).status, 403)
  const common = await login('comum@teste.dev')
  assert.equal((await common.call(`/api/products/${id}`, { price: 1 }, 'PUT')).status, 403)
  assert.equal((await admin.call(`/api/products/${id}`, { price: 6000 }, 'PUT')).status, 200)
})

test('link de cobrança não aceita valor alterado', async () => {
  const admin = await login('admin@teste.dev')
  const { path } = await (await admin.call('/api/payments/quick/link', { amount: 5000, description: 'Consultoria' })).json()
  const signature = new URL(path, BASE).searchParams.get('sig')
  routes.set('POST api.stripe.com/v1/payment_intents', { id: 'pi_q', client_secret: 'cs' })
  const pay = (amount, sig) => anonymous('/api/payments/quick', {
    amount, description: 'Consultoria', customerEmail: 'c@teste.dev', paymentProvider: 'STRIPE', signature: sig,
  })
  assert.equal((await pay(100, signature)).status, 403)
  assert.equal((await pay(5000, undefined)).status, 403)
  assert.equal((await pay(5000, signature)).status, 200)
})

test('Stripe: checkout, ativação, cancelamento e estorno', async () => {
  const user = await login('stripe@teste.dev')
  routes.set('POST api.stripe.com/v1/checkout/sessions', { id: 'cs_1', url: 'https://checkout.stripe.com/x' })
  assert.equal((await anonymous('/api/subscriptions/create', { provider: 'STRIPE', plan: 'monthly' })).status, 401)
  const created = await user.call('/api/subscriptions/create', { provider: 'STRIPE', plan: 'monthly' })
  assert.equal((await created.json()).url, 'https://checkout.stripe.com/x')
  const sent = new URLSearchParams(calls.findLast((call) => call.key.endsWith('checkout/sessions')).body)
  assert.equal(sent.get('subscription_data[metadata][userId]'), user.id)
  assert.equal(sent.get('line_items[0][price]'), 'price_m')

  const bad = await fetch(`${BASE}/api/payments/stripe/webhook`, { method: 'POST', body: '{}', headers: { 'stripe-signature': 'x' } })
  assert.equal(bad.status, 400)

  stripeSubscription('sub_1', user.id)
  assert.equal((await stripeEvent('checkout.session.completed', { subscription: 'sub_1' })).status, 200)
  const sub = await user.active()
  assert.equal(sub.planId, 'monthly')
  assert.ok(new Date(sub.currentPeriodEnd) > new Date(Date.now() + 29 * DAY * 1000))
  assert.equal((await user.call('/api/subscriptions/create', { provider: 'STRIPE', plan: 'annual' })).status, 409)

  // O estorno chega antes da fatura; depois a fatura chega repetida.
  const invoice = {
    id: 'in_1', object: 'invoice', amount_paid: 990, currency: 'brl', created: now(), status_transitions: { paid_at: now() },
    parent: { subscription_details: { subscription: 'sub_1', metadata: { userId: user.id } } },
  }
  routes.set('GET api.stripe.com/v1/charges/ch_1', { id: 'ch_1', payment_intent: 'pi_1', amount_refunded: 400, refunded: false, metadata: {} })
  routes.set('GET api.stripe.com/v1/invoice_payments', { object: 'list', data: [{ invoice: 'in_1' }], has_more: false })
  routes.set('GET api.stripe.com/v1/invoices/in_1', invoice)
  assert.equal((await stripeEvent('charge.refunded', { id: 'ch_1' })).status, 200)
  await stripeEvent('invoice.paid', invoice)
  await stripeEvent('invoice.paid', invoice)
  assert.deepEqual(await ledger('in_1'), [{ amount: 990, refundedAmount: 400, userId: user.id }])

  stripeSubscription('sub_1', user.id, { status: 'canceled' })
  await stripeEvent('customer.subscription.deleted', { id: 'sub_1' })
  assert.equal(await user.active(), null)
  // Um evento antigo entregue depois não devolve o acesso.
  await stripeEvent('customer.subscription.updated', { id: 'sub_1', status: 'active' })
  assert.equal(await user.active(), null)
})

test('pedido avulso: repetição, falha tardia e estorno', async () => {
  const id = await newOrder('STRIPE')
  const intent = { id: 'pi_o', metadata: { orderId: id } }
  await Promise.all([1, 2, 3].map(() => stripeEvent('payment_intent.succeeded', intent)))
  assert.equal(await orderStatus(id), 'PAID')
  assert.equal(await txCount(id), 1)
  await stripeEvent('payment_intent.payment_failed', intent)
  assert.equal(await orderStatus(id), 'PAID')

  const charge = { id: 'ch_o', payment_intent: 'pi_o', metadata: { orderId: id }, amount_refunded: 100, refunded: false }
  routes.set('GET api.stripe.com/v1/charges/ch_o', charge)
  await stripeEvent('charge.refunded', { id: 'ch_o' })
  assert.equal(await orderStatus(id), 'PAID')
  routes.set('GET api.stripe.com/v1/charges/ch_o', { ...charge, amount_refunded: 5000, refunded: true })
  await stripeEvent('charge.refunded', { id: 'ch_o' })
  assert.equal(await orderStatus(id), 'REFUNDED')
})

test('falha do provedor devolve 500 para o webhook ser reenviado', async () => {
  routes.set('GET api.stripe.com/v1/subscriptions/sub_fora', { status: 400, json: { error: { message: 'x' } } })
  assert.equal((await stripeEvent('customer.subscription.updated', { id: 'sub_fora' })).status, 500)
})

function mpWebhook(type, id, secret = 'mp-secret') {
  const ts = String(Date.now())
  const v1 = crypto.createHmac('sha256', secret).update(`id:${id.toLowerCase()};request-id:r1;ts:${ts};`).digest('hex')
  return fetch(`${BASE}/api/payments/mercadopago/webhook?data.id=${id}&type=${type}`, {
    method: 'POST', body: JSON.stringify({ type, data: { id } }),
    headers: { 'x-signature': `ts=${ts},v1=${v1}`, 'x-request-id': 'r1' },
  })
}

test('Mercado Pago: assinatura, cancelamento e pagamento avulso', async () => {
  const user = await login('mp@teste.dev')
  const pre = {
    id: 'PRE1', status: 'pending', external_reference: user.id, init_point: 'https://mp/x', auto_recurring: { frequency: 12 },
  }
  const set = (extra) => routes.set('GET api.mercadopago.com/preapproval/PRE1', { ...pre, ...extra })
  routes.set('POST api.mercadopago.com/preapproval', pre)
  set({})
  const created = await user.call('/api/subscriptions/create', { provider: 'MERCADOPAGO', plan: 'annual' })
  assert.equal((await created.json()).url, 'https://mp/x')
  assert.equal(await user.active(), null)

  const next = new Date(Date.now() + 365 * DAY * 1000).toISOString()
  set({ status: 'authorized', next_payment_date: next })
  assert.equal((await mpWebhook('subscription_preapproval', 'PRE1', 'errado')).status, 401)
  assert.equal(await user.active(), null)
  assert.equal((await mpWebhook('subscription_preapproval', 'PRE1')).status, 200)
  assert.equal((await user.active()).planId, 'annual')

  // Cancelar depois de pagar mantém o acesso até o fim; sem pagamento, corta.
  routes.set('PUT api.mercadopago.com/preapproval/PRE1', () => {
    set({ status: 'cancelled', summarized: { charged_quantity: 1 } })
    return pre
  })
  assert.equal((await user.call('/api/subscriptions/cancel', {})).status, 200)
  assert.equal((await user.active()).cancelAtPeriodEnd, true)
  set({ status: 'cancelled', summarized: { charged_quantity: null } })
  await mpWebhook('subscription_preapproval', 'PRE1')
  assert.equal(await user.active(), null)

  const order = await newOrder('MERCADOPAGO')
  routes.set('GET api.mercadopago.com/v1/payments/77', { id: 77, status: 'approved', external_reference: order })
  await mpWebhook('payment', '77')
  assert.equal(await orderStatus(order), 'PAID')
  routes.set('GET api.mercadopago.com/v1/payments/77', { id: 77, status: 'refunded', external_reference: order })
  await mpWebhook('payment', '77')
  assert.equal(await orderStatus(order), 'REFUNDED')
})

function pixWebhook(event, id, { secret = 'pix-secret', tamper = '' } = {}) {
  const body = JSON.stringify({ event, data: { transparent: { id } } })
  return fetch(`${BASE}/api/payments/pix/webhook?webhookSecret=${secret}`, {
    method: 'POST', body: body + tamper,
    headers: { 'x-webhook-signature': crypto.createHmac('sha256', ABACATE_KEY).update(body).digest('base64') },
  })
}

test('PIX: pedido e assinatura pelo mesmo webhook', async () => {
  const order = await newOrder('ABACATEPAY', 'pix_order')
  assert.equal((await pixWebhook('transparent.completed', 'pix_order', { secret: 'x' })).status, 401)
  assert.equal((await pixWebhook('transparent.completed', 'pix_order', { tamper: ' ' })).status, 401)
  assert.equal(await orderStatus(order), 'PENDING')
  await pixWebhook('transparent.completed', 'pix_order')
  await pixWebhook('transparent.completed', 'pix_order')
  assert.equal(await orderStatus(order), 'PAID')
  assert.equal(await txCount(order), 1)

  const user = await login('pix@teste.dev')
  const other = await login('pix2@teste.dev')
  const charge = {
    id: 'pix_sub', status: 'PENDING', brCode: '000', brCodeBase64: 'data:,', expiresAt: new Date(Date.now() + DAY * 1000).toISOString(),
  }
  routes.set('POST api.abacatepay.com/v2/transparents/create', { success: true, data: charge })
  routes.set('GET api.abacatepay.com/v2/transparents/check', { success: true, data: { ...charge, status: 'PAID' } })
  assert.equal((await (await user.call('/api/subscriptions/pix', {})).json()).id, 'pix_sub')
  assert.equal((await other.call('/api/subscriptions/pix?id=pix_sub')).status, 404)
  // Webhook e polling confirmam ao mesmo tempo.
  await Promise.all([pixWebhook('transparent.completed', 'pix_sub'), user.call('/api/subscriptions/pix?id=pix_sub')])
  assert.equal((await user.active()).planId, 'annual')
  assert.deepEqual(await ledger('pix_sub'), [{ amount: 7990, refundedAmount: 0, userId: user.id }])
  await pixWebhook('transparent.refunded', 'pix_sub')
  assert.equal(await user.active(), null)
  assert.equal((await ledger('pix_sub'))[0].refundedAmount, 7990)
})

const PLAY = `androidpublisher.googleapis.com/androidpublisher/v3/applications/${PACKAGE}`
function playSubscription(token, state, { days = 30, ack = 'ACKNOWLEDGED', account, product = 'premium_monthly' } = {}) {
  routes.set(`GET ${PLAY}/purchases/subscriptionsv2/tokens/${token}`, {
    subscriptionState: `SUBSCRIPTION_STATE_${state}`,
    acknowledgementState: `ACKNOWLEDGEMENT_STATE_${ack}`,
    startTime: new Date().toISOString(),
    externalAccountIdentifiers: account && { obfuscatedExternalAccountId: account },
    lineItems: [{
      productId: product, expiryTime: new Date(Date.now() + days * DAY * 1000).toISOString(),
      latestSuccessfulOrderId: `GPA.${token}`, autoRenewingPlan: { autoRenewEnabled: state === 'ACTIVE' },
    }],
  })
}
function playOrder(token, state, refunds = []) {
  routes.set(`GET ${PLAY}/orders/GPA.${token}`, {
    state, createTime: new Date().toISOString(), total: { currencyCode: 'BRL', units: '9', nanos: 900000000 },
    orderHistory: { partialRefundEvents: refunds.map((units) => ({ state: 'PROCESSED_SUCCESSFULLY', refundDetails: { total: { units } } })) },
  })
}
function rtdn(token, secret = 'rtdn', packageName = PACKAGE) {
  const data = Buffer.from(JSON.stringify({ packageName, subscriptionNotification: { purchaseToken: token } })).toString('base64')
  return anonymous(`/api/iap/google-play-rtdn?secret=${secret}`, { message: { data } })
}
const cron = (name) => fetch(`${BASE}/api/cron/${name}`, { method: 'POST', headers: { authorization: 'Bearer cron' } })

test('Google Play: compra, dono, cancelamento e estorno', async () => {
  const user = await login('play@teste.dev')
  const other = await login('play2@teste.dev')
  playSubscription('tok1', 'ACTIVE', { ack: 'PENDING', account: user.id })
  playOrder('tok1', 'PROCESSED')
  routes.set(`POST ${PLAY}/purchases/subscriptions/premium_monthly/tokens/tok1:acknowledge`, {})

  assert.equal((await other.call('/api/iap/validate-google-play', { purchaseToken: 'tok1' })).status, 409)
  const bought = await user.call('/api/iap/validate-google-play', { purchaseToken: 'tok1' })
  assert.equal((await bought.json()).status, 'active')
  assert.ok(calls.some((call) => call.key.endsWith('tok1:acknowledge')))
  assert.equal((await user.active()).planId, 'monthly')
  assert.deepEqual(await ledger('GPA.tok1'), [{ amount: 990, refundedAmount: 0, userId: user.id }])

  assert.equal((await rtdn('tok1', 'errado')).status, 401)
  playSubscription('tok1', 'CANCELED')
  await rtdn('tok1')
  assert.equal((await user.active()).cancelAtPeriodEnd, true)

  playOrder('tok1', 'PARTIALLY_REFUNDED', ['4'])
  assert.equal((await cron('reconcile-google-play')).status, 200)
  assert.equal((await ledger('GPA.tok1'))[0].refundedAmount, 400)

  playSubscription('tok1', 'EXPIRED', { days: -1 })
  await rtdn('tok1')
  assert.equal(await user.active(), null)
})

test('Google Play: a notificação sozinha encontra o dono da compra', async () => {
  const user = await login('play3@teste.dev')
  playSubscription('tok2', 'ACTIVE', { account: user.id, product: 'premium_annual' })
  playOrder('tok2', 'PROCESSED')
  assert.equal((await rtdn('tok2')).status, 200)
  assert.equal((await user.active()).planId, 'annual')
})

test('Google Play fora do ar não corta o acesso de quem pagou', async () => {
  const user = await login('play4@teste.dev')
  playSubscription('tok3', 'ACTIVE', { account: user.id })
  playOrder('tok3', 'PROCESSED')
  await user.call('/api/iap/validate-google-play', { purchaseToken: 'tok3' })
  for (const status of [503, 404]) {
    routes.set(`GET ${PLAY}/purchases/subscriptionsv2/tokens/tok3`, { status, json: {} })
    assert.ok((await (await cron('reconcile-google-play')).json()).errored > 0)
    assert.ok(await user.active())
  }
  routes.set(`GET ${PLAY}/purchases/subscriptionsv2/tokens/tok3`, { status: 503, json: {} })
  assert.equal((await rtdn('tok3')).status, 500)
})

test('conciliação da Stripe recupera webhooks perdidos', async () => {
  const user = await login('cron@teste.dev')
  stripeSubscription('sub_c', user.id)
  await stripeEvent('customer.subscription.created', { id: 'sub_c' })
  assert.ok(await user.active())
  stripeSubscription('sub_c', user.id, { status: 'unpaid' })
  routes.set('GET api.stripe.com/v1/invoices', { object: 'list', has_more: false, data: [] })
  routes.set('GET api.stripe.com/v1/refunds', { object: 'list', has_more: false, data: [] })
  assert.equal((await fetch(`${BASE}/api/cron/reconcile-stripe`, { method: 'POST' })).status, 401)
  assert.equal((await (await cron('reconcile-stripe')).json()).errored, 0)
  assert.equal(await user.active(), null)
})

test('limite de requisições ignora IP inventado pelo cliente', async () => {
  const hit = (i) => fetch(`${BASE}/api/payments/stripe/create`, {
    method: 'POST', body: '{}', headers: { 'content-type': 'application/json', 'x-forwarded-for': `1.1.1.${i}, 203.0.113.9` },
  })
  const statuses = []
  for (let i = 0; i < 11; i++) statuses.push((await hit(i)).status)
  assert.deepEqual(statuses, [...Array(10).fill(400), 429])
})
