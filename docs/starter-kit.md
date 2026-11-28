# Starter kit SaaS

## Criar um projeto

1. Clone o template ou use **Use this template** no GitHub. Edite `app.config.ts` com nome, descrição, domínio HTTPS, pacote Android, deep link e produtos IAP do app.
2. Com Node 22.18 ou superior, rode `npm ci` e `npm run icons -- caminho/logo.png "#171717"`. Use um PNG quadrado de 1024 × 1024 para gerar Android, Apple, favicon, PWA com ícone maskable e artes de loja em `store-assets/`.
3. Rode `docker compose up --build`. O app está em `127.0.0.1:3002` e o console MinIO em `127.0.0.1:9001`. O PostgreSQL e o bucket privado têm volumes separados. As senhas desse Compose são somente para desenvolvimento local. Se mudar o usuário, senha ou banco, defina também `COMPOSE_DATABASE_URL` com a URL interna e codifique caracteres reservados da senha. Os valores opcionais de `.env.docker` configuram pagamentos sandbox.
4. Para rodar o app fora do Docker, use `docker compose up -d db minio storage-init`, copie `.env.example` para `.env.local`, rode `npm run db:migrate:deploy` e `npm run dev`.
5. Para produção, use `Dockerfile`, um banco por app e um bucket privado com usuário restrito ao bucket. A URL do banco, as chaves S3 e as credenciais servidor ficam no ambiente de runtime. Variáveis de SDK público `NEXT_PUBLIC_*` que o cliente usa precisam estar no build do Next. O workflow **Web** executa CI no push e só dispara deploy por solicitação manual.

O manifest, Open Graph, robots e sitemap seguem `app.config.ts`. O service worker mostra uma tela de reconexão quando uma navegação falha. Checkout, APIs e dados de conta permanecem na rede.

## Cofre único no macOS

Neste Mac, rode `npm run secrets -- profile` para listar os perfis provisionados. `npm run secrets -- profile NOME` lista referências. `npm run secrets -- profile NOME VARIAVEL -- comando` injeta somente as variáveis pedidas. O índice local `~/.config/saas-starter/production-profiles.json` guarda referências. Os valores ficam no Keychain.


Use o serviço `com.felvieira.saas-starter` no Acesso às Chaves. As referências funcionam em qualquer checkout no Mac. O comando registra os nomes e injeta os valores no processo escolhido. A operação de cadastro preserva entradas existentes quando o valor diverge.

```bash
# Importar de um ambiente já existente e confiável
npm run secrets -- import-env /caminho/ambiente.env exemplo-prod STRIPE_SECRET_KEY STRIPE_WEBHOOK_SECRET
npm run secrets -- put shared/PLAY_STORE_SERVICE_ACCOUNT_JSON < /caminho/publicador.json
npm run secrets -- put exemplo-prod/FIREBASE_GOOGLE_SERVICES_JSON < /caminho/google-services.json

# Conferir credenciais e escolher referências explicitamente
npm run secrets -- check exemplo-prod/STRIPE_SECRET_KEY shared/PLAY_STORE_SERVICE_ACCOUNT_JSON
npm run secrets -- with STRIPE_SECRET_KEY=exemplo-prod/STRIPE_SECRET_KEY -- npm run dev
```

Use um perfil por app e ambiente. Se dois apps usam a mesma chave de provedor **e** a mesma conta e escopo, mantenha uma única entrada em um perfil de conta e aponte ambos explicitamente para ela. Use referências por app para chave de webhook e para credenciais locais de banco, storage, OAuth, sessão, FCM e upload signing. Separe ambientes de teste e produção. O importador aceita `ABACATEPAY_API_KEY`, `ABACATE_PAY_API_KEY`, `ABACATEPAY_WEBHOOK_SECRET` `FIREBASE_ADMIN_SDK_JSON`, `FIREBASE_ADMIN_SA_JSON`, `MERCADO_PAGO_ACCESS_TOKEN` e `MERCADO_PAGO_WEBHOOK_SECRET` como aliases de origem. Use o perfil de produção para os aliases de chave PIX.

Para provisionar um ambiente GitHub já criado, escolha o repositório de destino de forma explícita.

```bash
npm run secrets -- with PLAY_STORE_SERVICE_ACCOUNT_JSON=shared/PLAY_STORE_SERVICE_ACCOUNT_JSON -- \
  sh -c 'printf "%s" "$PLAY_STORE_SERVICE_ACCOUNT_JSON" | gh secret set PLAY_STORE_SERVICE_ACCOUNT_JSON --env play-release --repo felvieira/MEU_REPO'
```

O JSON publicador só entra no job de publicação. O aplicativo Android recebe `google-services.json` registrado para o pacote dele. O backend recebe `FCM_SERVICE_ACCOUNT_JSON` para push e `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON` para validação de compras quando habilitadas. Use a permissão mínima exigida pelo app no Play Console.

## Android

1. Configure `productionUrl` com o site deste app. O WebView Android carrega essa origem HTTPS e a capacidade Tauri permite acesso à ponte nativa nessa origem. O Next roda no servidor e fornece as APIs na mesma origem. Valide login no dispositivo, incluindo o fluxo de navegador externo se usar OAuth.
2. Para Firebase no build Android, cadastre a identidade do app no Firebase, baixe o JSON de cliente e forneça-o como `FIREBASE_GOOGLE_SERVICES_JSON` no ambiente GitHub `android-signing`. Localmente, materialize o mesmo JSON com `npm run secrets -- firebase-file exemplo-prod/FIREBASE_GOOGLE_SERVICES_JSON com.exemplo.app firebase/google-services.json`. A preparação valida o pacote antes de copiar.
3. Gere o keystore de upload por app usando [android-signing](../android-signing/README.md). No ambiente `android-signing`, cadastre `KEYSTORE_BASE64`, `KEY_ALIAS`, `KEYSTORE_PASSWORD` e `KEY_PASSWORD` quando diferente. O job monta os arquivos de assinatura durante a execução e verifica as assinaturas dos dois artefatos.
4. Execute **Android Release** com `publish_internal=false` para obter APK e AAB. Depois de validar o APK no dispositivo e configurar o ambiente `play-release`, o mesmo workflow aceita enviar um rascunho à faixa interna.
5. Para iterar localmente com SDK, Java 17 e Rust, rode `npm run tauri:android:init`, `node scripts/configure-android-project.js` e `npm run tauri:android:dev`. O template empacota ARM64 com target SDK 36 na CI.

## Replicar em apps existentes

Use os nomes atuais no app de origem e mapeie aliases no comando de provisionamento, sem renomear o runtime de uma vez. Importe do ambiente configurado, confira as permissões da credencial e valide em staging antes de trocar produção. Preserve os valores existentes na plataforma até confirmar o primeiro deploy. Em caso de falha, restaure a configuração anterior da plataforma. O starter torna esse fluxo repetível sem acoplar o runtime de produção ao Keychain do Mac.

Referências [Stripe](https://docs.stripe.com/keys), [AbacatePay](https://abacatepay.readme.io/reference/webhooks), [Firebase para Android](https://firebase.google.com/docs/android/setup), [Google Play Developer API](https://developers.google.com/android-publisher/getting_started), [capabilities Tauri](https://v2.tauri.app/security/capabilities/).
