# App Store

1. O app chama `buySubscription('ios', productId, account)`, que envia `User.appAccountToken` na compra. A Apple só aceita UUID nesse campo.
2. O StoreKit devolve a transação assinada e o app a envia para `POST /api/iap/validate-app-store`.
3. O servidor confere a assinatura com a raiz da Apple, consulta a App Store Server API e grava a assinatura.

Renovação, cancelamento e estorno chegam em `/api/iap/app-store-notifications`. A conciliação diária cobre avisos perdidos.

| Estado na Apple | Status local | Acesso |
|---|---|---|
| Ativa | `active` | Sim |
| Em tolerância | `active` | Até o fim da tolerância |
| Tentando cobrar | `on_hold` | Não |
| Vencida | `expired` | Não |
| Estornada ou revogada | `canceled` | Não |

Compras de Sandbox são aceitas em produção porque a revisão da Apple e o TestFlight usam esse ambiente. As do Xcode são recusadas: não têm assinatura da Apple.

## Configuração

1. Em App Store Connect, crie um grupo de assinaturas com os IDs de `APP_CONFIG.iap`.
2. Em **Usuários e acesso, Integrações, Compra no app**, gere a chave. Preencha `APP_STORE_ISSUER_ID`, `APP_STORE_KEY_ID` e `APP_STORE_PRIVATE_KEY` com o conteúdo do `.p8`.
3. `APP_STORE_APP_ID` é o ID numérico em **Informações do app**.
4. Em **Informações do app, Notificações do servidor**, informe a URL na versão 2 para Produção e Sandbox.
5. Agende `POST /api/cron/reconcile-app-store` uma vez por dia.
