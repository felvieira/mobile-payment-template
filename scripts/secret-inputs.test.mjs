import assert from 'node:assert/strict'
import { test } from 'node:test'
import { normalizeSecret, validateFirebaseConfig } from './secret-inputs.mjs'

test('rejects masked secrets and separates the Google JSON formats', () => {
  const service = JSON.stringify({ type: 'service_account', client_email: 'fake@example.invalid',
    private_key: '-----BEGIN PRIVATE KEY-----\nfixture' })
  const firebase = JSON.stringify({ client: [{ client_info: { android_client_info: { package_name: 'com.example.app' } } }] })
  assert.throws(() => normalizeSecret('STRIPE_SECRET_KEY', '***'))
  assert.equal(normalizeSecret('GOOGLE_PLAY_SERVICE_ACCOUNT_JSON', service), service)
  assert.throws(() => normalizeSecret('PLAY_STORE_SERVICE_ACCOUNT_JSON', firebase))
  assert.doesNotThrow(() => validateFirebaseConfig(firebase, 'com.example.app'))
  assert.throws(() => validateFirebaseConfig(firebase, 'com.example.other'))
  assert.throws(() => validateFirebaseConfig(service, 'com.example.app'))
})
