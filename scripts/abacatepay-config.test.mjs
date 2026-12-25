import assert from 'node:assert/strict'
import { test } from 'node:test'
import { getAbacateApiKey } from '../src/lib/abacatepay-config.ts'

test('never falls back to the key of the other environment', () => {
  Object.assign(process.env, {
    ABACATE_PAY_ENV: 'dev',
    ABACATE_PAY_DEV_API_KEY: 'dev-fixture',
    ABACATE_PAY_PROD_API_KEY: 'prod-fixture',
  })
  assert.equal(getAbacateApiKey(), 'dev-fixture')
  process.env.ABACATE_PAY_ENV = 'prod'
  assert.equal(getAbacateApiKey(), 'prod-fixture')
  delete process.env.ABACATE_PAY_PROD_API_KEY
  assert.equal(getAbacateApiKey(), undefined)
})
