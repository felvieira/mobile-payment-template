# Testes e publicação

```sh
npm run typecheck
npm run test:starter
npm run build && DATABASE_URL=postgresql://.../banco_descartavel npm run test:integration
```

`test:integration` **apaga os dados do banco indicado**. Ele sobe o app compilado, simula Stripe, Mercado Pago, AbacatePay e Google por HTTP e cobre login, permissões, pagamento, estorno, repetição de webhook e queda do provedor.

O workflow **Web** roda tudo isso em cada push. Com `deploy=true` ele chama o webhook do Coolify. A imagem aplica as migrações antes de iniciar. Passe as variáveis `NEXT_PUBLIC_*` como argumentos do build.

O cron `POST /api/cron/reconcile-ai` conclui as gerações de IA de quem fechou a tela. Agende a cada 5 minutos.

O workflow **Apps e imagem** roda em PRs que mexem na parte nativa ou no Docker. Ele compila e abre o app no emulador Android e no simulador iOS, e sobe a imagem com um banco vazio.

O workflow **Android Release** gera APK e AAB assinados. Os segredos estão no [guia do starter](../starter-kit.md). Com `publish_internal=true` ele cria um rascunho na faixa interna.

`TRUSTED_PROXY_HOPS` informa quantos proxies existem na frente do app. O padrão, 1, serve para o Coolify. Com Cloudflare na frente do Coolify, use 2.
