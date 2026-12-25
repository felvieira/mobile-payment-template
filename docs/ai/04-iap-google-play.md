# Google Play

1. O app chama `buySubscription('android', productId, account)`, que envia o ID do usuário como `obfuscatedAccountId`.
2. O Google devolve o `purchaseToken` e o app o envia para `POST /api/iap/validate-google-play`.
3. `syncPlaySubscription` consulta `purchases.subscriptionsv2`, grava a assinatura, confirma a compra e registra o pedido no livro.

A confirmação é obrigatória: sem ela o Google estorna em 3 dias. Se o app fechar entre os passos 1 e 2, a notificação RTDN acha o dono pelo ID enviado na compra. O botão Restaurar compra faz o mesmo sob demanda.

Uma compra já ligada a outro usuário responde 409.

| Estado no Google | Status local | Acesso |
|---|---|---|
| Ativa ou em tolerância | `active` | Sim |
| Cancelada, dentro do período | `active`, sem renovação | Até o vencimento |
| Em espera, pausada ou pendente | `on_hold`, `paused`, `pending` | Não |
| Vencida | `expired` | Não |

## Configuração

- `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON`: conta de serviço com "Gerenciar pedidos e assinaturas" e "Ver dados financeiros" na Play Console.
- `RTDN_WEBHOOK_SECRET`: mesmo valor do parâmetro `secret` na assinatura push do Pub/Sub. Sem ele a rota recusa tudo.
- Pacote e IDs de produto vêm de `app.config.ts`.

O plugin usa a Billing Library 8, aceita para novos envios até 31/08/2027. Teste com uma conta de teste na faixa interna: compra não funciona em APK instalado fora da Play.
