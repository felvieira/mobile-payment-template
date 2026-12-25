# Google Play: configuração no painel

O funcionamento está em [docs/ai/04-iap-google-play.md](../ai/04-iap-google-play.md).

1. Crie o app na Play Console com o `packageName` de `app.config.ts`.
2. Em **Monetização, Assinaturas**, crie os IDs de `APP_CONFIG.iap` e ative um plano básico em cada um.
3. No Google Cloud, crie uma conta de serviço, gere a chave JSON e guarde em `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON`. Ative a **Google Play Android Developer API** no projeto.
4. Na Play Console, em **Usuários e permissões**, convide o e-mail da conta de serviço com acesso a dados financeiros e a pedidos e assinaturas.
5. No Pub/Sub, crie um tópico e dê o papel de publicador a `google-play-developer-notifications@system.gserviceaccount.com`.
6. Crie uma assinatura push do tópico para `https://seu-dominio/api/iap/google-play-rtdn?secret=RTDN_WEBHOOK_SECRET`.
7. Em **Monetização, Configuração**, informe o tópico e envie a notificação de teste.
8. Agende `POST /api/cron/reconcile-google-play` uma vez por dia.

| Sintoma | Causa provável |
|---|---|
| 503 na validação | `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON` ausente |
| `INVALID_PURCHASE` | Token de outro pacote ou produto fora de `APP_CONFIG.iap` |
| `Google Play API 401` ou `403` | Conta de serviço sem permissão na Play Console |
| Livro sem pedidos | Falta a permissão de dados financeiros |
