# Pagamentos

## Pedido avulso

`POST /api/payments/{stripe,mercadopago,pix}/create` cria um `Order` com o preço do produto no banco. O webhook do provedor chama `settleOrder`, que aceita só estas mudanças:

- `PENDING`, `FAILED` ou `EXPIRED` para `PAID`
- `PENDING` para `FAILED`
- `PAID` para `REFUNDED`

Notificação repetida ou atrasada não altera nada. Estorno parcial não muda o pedido.

Cobrança com valor livre (`/quick-checkout`) só funciona por link gerado no admin. O link leva uma assinatura do valor e da descrição.

## Assinatura

| Provedor | Início | Renova |
|---|---|---|
| Stripe | `POST /api/subscriptions/create` com `STRIPE` | Sim |
| Mercado Pago | `POST /api/subscriptions/create` com `MERCADOPAGO` | Sim |
| PIX AbacatePay | `POST /api/subscriptions/pix`, só anual | Não |
| Google Play | Compra no app, ver [04](04-iap-google-play.md) | Sim |
| App Store | Compra no app, ver [09](09-iap-app-store.md) | Sim |

Todas exigem sessão e gravam `Subscription` com `planId` igual a `monthly` ou `annual`. `POST /api/subscriptions/cancel` desliga a renovação e mantém o acesso até o fim do período pago.

`consumeQuota` em `src/lib/access` aplica limites por plano.

## Webhooks

| Provedor | URL | Eventos |
|---|---|---|
| Stripe | `/api/payments/stripe/webhook` | `checkout.session.completed`, `customer.subscription.created`, `.updated`, `.deleted`, `invoice.paid`, `charge.refunded`, `payment_intent.succeeded`, `payment_intent.payment_failed` |
| Mercado Pago | `/api/payments/mercadopago/webhook` | Pagamentos, Planos e assinaturas |
| AbacatePay | `/api/payments/pix/webhook` | `transparent.completed`, `transparent.refunded`, `transparent.lost` |
| Google Play | `/api/iap/google-play-rtdn?secret=...` | Todos |
| App Store | `/api/iap/app-store-notifications` | Notificações V2 |

Falha ao processar responde 500 para o provedor tentar de novo.

## Livro e conciliação

`LedgerEntry` guarda cobranças confirmadas de assinatura e o valor estornado, para todos os provedores.

Agende uma vez por dia, com `Authorization: Bearer $CRON_SECRET`:

```sh
curl -fsS -X POST -H "Authorization: Bearer $CRON_SECRET" https://app.example.com/api/cron/reconcile-stripe
curl -fsS -X POST -H "Authorization: Bearer $CRON_SECRET" https://app.example.com/api/cron/reconcile-google-play
curl -fsS -X POST -H "Authorization: Bearer $CRON_SECRET" https://app.example.com/api/cron/reconcile-app-store
curl -fsS -X POST -H "Authorization: Bearer $CRON_SECRET" https://app.example.com/api/cron/reconcile-mercadopago
```

Verifique `errored` na resposta. Se o Google não reconhecer uma compra ainda vigente, a rotina conta erro e mantém o acesso, porque a causa pode ser configuração.

## Novo provedor

Pedido avulso: implemente `IPaymentProvider`, registre em `payment-service.ts` e chame `settleOrder` no webhook. Assinatura: escreva uma função de sincronização como `syncMPSubscription`.
