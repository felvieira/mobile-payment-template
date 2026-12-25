# Notificações

`NativeBridge`, no layout raiz, roda só no Android com usuário logado: pede permissão, obtém o token FCM e registra em `/api/notifications/register`.

```sh
curl -X POST https://app.example.com/api/notifications/send \
  -H "Authorization: Bearer $NOTIFICATIONS_ADMIN_TOKEN" -H 'Content-Type: application/json' \
  -d '{"userId":"ID","title":"Olá","body":"Seu relatório ficou pronto","url":"/status"}'
```

O envio alcança todos os aparelhos do usuário e apaga tokens de quem desinstalou. Do servidor, use `sendPushToUser`. `url` aceita só caminhos do próprio app.

Requisitos: `FCM_SERVICE_ACCOUNT_JSON` no servidor e `firebase/google-services.json` no build. Sem o arquivo, o app funciona sem push.

Aviso local: `notify` em `src/lib/notifications/local.ts`.
