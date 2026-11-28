import { SendEmailCommand, SESv2Client } from '@aws-sdk/client-sesv2'
import type { RenderedEmail } from './templates'

type SesTransport = { send(command: SendEmailCommand): Promise<{ MessageId?: string }> }

const emailAddress = /^[^\s<>,;@:]+@[^\s<>,;@:]+\.[^\s<>,;@:.]+$/
let cachedClient: { region: string; client: SESv2Client } | undefined

export async function sendTransactionalEmail(to: string, message: RenderedEmail, transport?: SesTransport) {
  if (typeof window !== 'undefined') throw new Error('Envie e-mails somente pelo servidor')

  const region = process.env.AWS_SES_REGION || process.env.AWS_REGION
  const from = process.env.AWS_SES_FROM_EMAIL
  const replyTo = process.env.AWS_SES_REPLY_TO_EMAIL
  if (!region || !from) throw new Error('Configure AWS_SES_REGION e AWS_SES_FROM_EMAIL')
  if (![to, from].every(address => emailAddress.test(address)) || (replyTo && !emailAddress.test(replyTo))) {
    throw new Error('Endereço de e-mail inválido')
  }

  if (!transport && cachedClient?.region !== region) {
    cachedClient = { region, client: new SESv2Client({ region, maxAttempts: 1 }) }
  }

  const command = new SendEmailCommand({
    FromEmailAddress: from,
    Destination: { ToAddresses: [to] },
    ReplyToAddresses: replyTo ? [replyTo] : undefined,
    ConfigurationSetName: process.env.AWS_SES_CONFIGURATION_SET || undefined,
    EmailTags: [{ Name: 'template', Value: message.template }],
    Content: {
      Simple: {
        Subject: { Data: message.subject, Charset: 'UTF-8' },
        Body: {
          Html: { Data: message.html, Charset: 'UTF-8' },
          Text: { Data: message.text, Charset: 'UTF-8' },
        },
      },
    },
  })

  const result = await (transport ?? cachedClient!.client).send(command)
  if (!result.MessageId) throw new Error('O SES não retornou um ID de mensagem')
  return result.MessageId
}
