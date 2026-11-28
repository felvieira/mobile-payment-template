export type EmailTemplate =
  | { name: 'welcome'; recipientName?: string }
  | { name: 'verify-email'; verificationUrl: string }
  | { name: 'payment-confirmed'; amount: string; reference: string }

export type RenderedEmail = {
  template: EmailTemplate['name']
  subject: string
  text: string
  html: string
}

type EmailBrand = { name: string; productionUrl: string }

function escapeHtml(value: string) {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;').replaceAll("'", '&#39;')
}

function httpsUrl(value: string) {
  const url = new URL(value)
  if (url.protocol !== 'https:' || url.username || url.password) {
    throw new Error('O link do e-mail deve usar HTTPS sem credenciais')
  }
  return url
}

export function renderEmail(brand: EmailBrand, template: EmailTemplate): RenderedEmail {
  const site = httpsUrl(brand.productionUrl)
  let heading: string
  let paragraphs: string[]
  let link: { label: string; url: URL }

  switch (template.name) {
    case 'welcome':
      heading = 'Boas-vindas'
      paragraphs = [
        template.recipientName ? `Olá, ${template.recipientName}!` : 'Olá!',
        `Sua conta em ${brand.name} está pronta.`,
      ]
      link = { label: 'Abrir aplicativo', url: site }
      break
    case 'verify-email': {
      const url = httpsUrl(template.verificationUrl)
      if (url.origin !== site.origin) throw new Error('A verificação deve apontar para o domínio do app')
      heading = 'Confirme seu e-mail'
      paragraphs = [
        `Confirme seu endereço para continuar em ${brand.name}.`,
        'Se você não solicitou a confirmação, ignore esta mensagem.',
      ]
      link = { label: 'Confirmar e-mail', url }
      break
    }
    case 'payment-confirmed':
      heading = 'Pagamento confirmado'
      paragraphs = [
        `Recebemos seu pagamento em ${brand.name}.`,
        `Valor: ${template.amount}`,
        `Referência: ${template.reference}`,
      ]
      link = { label: 'Ver histórico', url: new URL('/history', site) }
      break
  }

  const text = [heading, ...paragraphs, `${link.label}: ${link.url.href}`].join('\n\n')
  const body = paragraphs.map(line => `<p style="margin:0 0 16px">${escapeHtml(line)}</p>`).join('')
  const html = `<!doctype html>
<html lang="pt-BR">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;background:#f4f5f7;color:#171717;font:16px/1.55 Arial,sans-serif">
<table role="presentation" style="width:100%;border-spacing:0"><tr><td style="padding:32px 16px">
<table role="presentation" style="width:100%;max-width:560px;margin:auto;background:#fff;border-spacing:0">
<tr><td style="padding:32px">
<p style="margin:0 0 16px;font-weight:bold">${escapeHtml(brand.name)}</p>
<h1 style="margin:0 0 16px;font-size:25px">${escapeHtml(heading)}</h1>
${body}
<a style="display:inline-block;background:#171717;color:#fff;padding:12px 18px;text-decoration:none"
href="${escapeHtml(link.url.href)}">${escapeHtml(link.label)}</a>
</td></tr></table>
</td></tr></table>
</body></html>`

  return { template: template.name, subject: `${heading} | ${brand.name}`, text, html }
}
