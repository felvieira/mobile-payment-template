import assert from 'node:assert/strict'
import { test } from 'node:test'
import { getAbacateApiKey, getAbacateWebhookSecret } from '../src/lib/abacatepay-config.ts'

test('selects the configured payment environment and accepts legacy names', () => {
  Object.assign(process.env, {
    ABACATE_PAY_ENV: 'dev',
    ABACATE_PAY_DEV_API_KEY: 'dev-fixture',
    ABACATE_PAY_PROD_API_KEY: 'prod-fixture',
    ABACATEPAY_API_KEY: 'legacy-fixture',
    ABACATE_PAY_WEBHOOK_SECRET: 'endpoint-fixture',
    ABACATEPAY_WEBHOOK_SECRET: 'legacy-webhook-fixture',
  })
  assert.equal(getAbacateApiKey(), 'dev-fixture')
  process.env.ABACATE_PAY_ENV = 'prod'
  assert.equal(getAbacateApiKey(), 'prod-fixture')
  assert.equal(getAbacateWebhookSecret(), 'endpoint-fixture')
  delete process.env.ABACATE_PAY_PROD_API_KEY
  delete process.env.ABACATE_PAY_WEBHOOK_SECRET
  assert.equal(getAbacateApiKey(), 'legacy-fixture')
  assert.equal(getAbacateWebhookSecret(), 'legacy-webhook-fixture')
})
