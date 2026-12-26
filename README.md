# Payment Hub

Base para SaaS web/PWA, Android e iOS com pagamentos, e-mail transacional pelo Amazon SES, PostgreSQL, MinIO e CI. Use o [guia do starter](docs/starter-kit.md) para clonar, gerar ícones e carregar credenciais do Acesso às Chaves.

```bash
npm ci
docker compose up --build
```

Abra http://localhost:3002. Para Android, siga a preparação do Firebase, assinatura e configuração do Google Play no guia.

## Paywall demo

- Web: `/paywall` com Stripe, Mercado Pago e PIX
- Android: só Google Play
- iPhone: só App Store

---

Sistema de pagamentos universal com suporte a múltiplos gateways, IAP, notificações push e admin para gestão de pedidos.

## Payment Gateways

### MercadoPago
- Checkout Pro (redirect)
- Transparente Cartão, PIX, Boleto
- Bricks: Payment, Card, Status, Wallet (4 widgets)
- QA ↔ PROD via variável `MERCADOPAGO_ENV`

### Stripe
- Payment Intent com Elements (cartão internacional)

### Abacate PIX
- PIX QR Code via Abacate Pay
- Simulação de pagamento em modo dev

### Google Play IAP (só Android)
- Validação de purchase token via Google Play Developer API
- Webhooks RTDN em tempo real (Pub/Sub)
- Reconciliação diária via cron, também para a Stripe

See [docs/integrations/](./docs/integrations/) for full setup guides per gateway.

## Recursos

- **Admin Dashboard**: CRUD de produtos e listagem de pedidos
- **Loja Virtual**: Catálogo de produtos com checkout integrado
- **Webhooks**: Confirmação automática de pagamentos
- **Docker Ready**: PostgreSQL + App containerizados
- **NextAuth**: Google OAuth integrado

### Chaves de pagamento

`npm run pay:keys` confere Stripe, Mercado Pago, AbacatePay, Google Play e App Store sem criar cobranças. Como criar cada uma: [docs/ai/12-chaves-pagamento.md](docs/ai/12-chaves-pagamento.md).

### IA

Texto, imagem, vídeo, voz e transcrição por um módulo só, com cota por plano, custo registrado e arquivos em bucket privado. Guias em [docs/ai/10-ia.md](docs/ai/10-ia.md) e [docs/ai/11-chaves-ia.md](docs/ai/11-chaves-ia.md).

O mapa de arquivos está em [TEMPLATE.md](TEMPLATE.md) e os guias em [docs/ai](docs/ai/00-overview.md).

## API Reference

### Pagamentos

```bash
# Stripe — Payment Intent
POST /api/payments/stripe/create
{ "productId": "...", "customerEmail": "..." }
# → { clientSecret, orderId }

# MercadoPago — Checkout Pro
POST /api/payments/mercadopago/create
{ "productId": "...", "customerEmail": "..." }
# → { initPoint }

# MercadoPago — Transparente Cartão
POST /api/payments/mercadopago/process-card
{ "token": "...", "productId": "...", ... }

# MercadoPago — Transparente PIX
POST /api/payments/mercadopago/process-pix
{ "productId": "...", "customerEmail": "...", ... }

# MercadoPago — Transparente Boleto
POST /api/payments/mercadopago/process-boleto
{ "productId": "...", "customerEmail": "...", ... }

# Abacate PIX — QR Code
POST /api/payments/pix/create
{ "productId": "...", "customerEmail": "...", "customerPhone": "...", "customerTaxId": "..." }
# → { brCode, brCodeBase64, orderId }

GET /api/payments/pix/status?orderId=...

# Google Play IAP — Validar compra
POST /api/iap/validate-google-play
{ "purchaseToken": "..." }
```

### Webhooks

Configure nos dashboards dos providers:

- **Stripe**: `https://seudominio.com/api/payments/stripe/webhook`
- **MercadoPago**: `https://seudominio.com/api/payments/mercadopago/webhook`
- **Abacate Pay**: `https://seudominio.com/api/payments/pix/webhook`
- **Google Play RTDN**: `https://seudominio.com/api/iap/google-play-rtdn?secret=RTDN_WEBHOOK_SECRET`

## Docker (Produção)

```bash
docker-compose up -d
```

## Tecnologias

- Next.js 16 (App Router)
- TypeScript
- Prisma ORM
- PostgreSQL
- TailwindCSS
- shadcn/ui
- Tauri 2 (Android e iOS)
- Docker

## Licença

MIT
