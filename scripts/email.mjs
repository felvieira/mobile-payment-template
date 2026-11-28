import { APP_CONFIG } from '../app.config.ts'
import { renderEmail } from '../src/lib/email/templates.ts'

const samples = {
  welcome: { name: 'welcome', recipientName: 'Pessoa de teste' },
  'verify-email': {
    name: 'verify-email',
    verificationUrl: new URL('/confirmar-email?token=exemplo', APP_CONFIG.productionUrl).href,
  },
  'payment-confirmed': { name: 'payment-confirmed', amount: 'R$ 49,90', reference: 'PEDIDO-TESTE' },
}

const [action, value, selection] = process.argv.slice(2)
const template = (action === 'preview' ? value : selection) || 'welcome'
if (!Object.hasOwn(samples, template) || (action !== 'preview' && (action !== 'send-test' || !value))) {
  console.error('Uso: npm run email:preview -- [template] ou npm run email:send-test -- DESTINO [template]')
  console.error('Templates: ' + Object.keys(samples).join(', '))
  process.exit(1)
}

const message = renderEmail(APP_CONFIG, samples[template])
if (action === 'preview') {
  process.stdout.write(message.html + '\n')
} else {
  const { sendTransactionalEmail } = await import('../src/lib/email/ses.ts')
  try {
    const id = await sendTransactionalEmail(value, {
      ...message,
      subject: '[TESTE] ' + message.subject,
    })
    console.log('Mensagem aceita pelo SES. ID: ' + id)
  } catch (error) {
    const detail = error.name === 'Error' ? error.message : error.name
    console.error('Falha no envio de teste. ' + detail)
    process.exitCode = 1
  }
}
