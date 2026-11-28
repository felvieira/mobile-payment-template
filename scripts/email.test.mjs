import assert from 'node:assert/strict'
import { test } from 'node:test'
import { renderEmail } from '../src/lib/email/templates.ts'
import { sendTransactionalEmail } from '../src/lib/email/ses.ts'

const brand = { name: 'Starter & Co', productionUrl: 'https://app.example.com' }

test('renders the three templates as text and safe HTML', () => {
  const welcome = renderEmail(brand, { name: 'welcome', recipientName: '<Pessoa>' })
  assert.match(welcome.text, /<Pessoa>/)
  assert.match(welcome.html, /&lt;Pessoa&gt;/)
  assert.match(welcome.html, /Starter &amp; Co/)
  assert.doesNotMatch(welcome.html, /<Pessoa>/)

  assert.throws(() => renderEmail(brand, {
    name: 'verify-email', verificationUrl: 'https://external.example.com/confirmar',
  }), /domínio/)
  assert.throws(() => renderEmail(brand, {
    name: 'verify-email', verificationUrl: 'javascript:alert(1)',
  }), /HTTPS/)
  const verificationUrl = 'https://app.example.com/confirmar?token=abc&lang=pt'
  const verify = renderEmail(brand, { name: 'verify-email', verificationUrl })
  assert.ok(verify.text.includes(verificationUrl))
  assert.ok(verify.html.includes('token=abc&amp;lang=pt'))

  const payment = renderEmail(brand, { name: 'payment-confirmed', amount: 'R$ 49,90', reference: 'QA-1' })
  assert.match(payment.html, /R\$ 49,90/)
  assert.match(payment.text, /QA-1/)
})

test('submits both body formats and sender details to SES without a network call', async () => {
  Object.assign(process.env, {
    AWS_SES_REGION: 'us-east-1',
    AWS_SES_FROM_EMAIL: 'app@example.com',
    AWS_SES_REPLY_TO_EMAIL: 'support@example.com',
    AWS_SES_CONFIGURATION_SET: 'starter-fixture',
  })
  const message = renderEmail(brand, { name: 'welcome' })
  const transport = { async send({ input }) {
    assert.equal(input.FromEmailAddress, 'app@example.com')
    assert.deepEqual(input.ReplyToAddresses, ['support@example.com'])
    assert.deepEqual(input.Destination.ToAddresses, ['person@example.net'])
    assert.equal(input.ConfigurationSetName, 'starter-fixture')
    assert.deepEqual(input.EmailTags, [{ Name: 'template', Value: 'welcome' }])
    assert.equal(input.Content.Simple.Subject.Data, message.subject)
    assert.equal(input.Content.Simple.Body.Html.Data, message.html)
    assert.equal(input.Content.Simple.Body.Text.Data, message.text)
    return { MessageId: 'fixture-id' }
  } }
  assert.equal(await sendTransactionalEmail('person@example.net', message, transport), 'fixture-id')
  await assert.rejects(sendTransactionalEmail('invalid', message, transport), /inválido/)
  await assert.rejects(sendTransactionalEmail('person@example.net', message, {
    async send() { return {} },
  }), /ID de mensagem/)
  delete process.env.AWS_SES_FROM_EMAIL
  await assert.rejects(sendTransactionalEmail('person@example.net', message, transport), /Configure/)
})
