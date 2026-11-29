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

## E-mail transacional com Amazon SES

O módulo usa o nome e a URL de `app.config.ts`. Inclui boas-vindas, confirmação de endereço e confirmação de pagamento em HTML e texto puro. A versão de texto acompanha todo envio.

```bash
npm run --silent email:preview -- welcome > /tmp/saas-welcome.html
npm run --silent email:preview -- payment-confirmed > /tmp/saas-payment.html
```

No ambiente do servidor, configure `AWS_SES_REGION` e `AWS_SES_FROM_EMAIL` com a região e o endereço de uma identidade verificada no SES. `AWS_SES_REPLY_TO_EMAIL` direciona respostas e `AWS_SES_CONFIGURATION_SET` vincula eventos do SES. O SDK usa a cadeia padrão de credenciais da AWS. Use uma role IAM ou injete as credenciais do perfil do app pelo Keychain e pelo ambiente de runtime. A role de envio precisa de `ses:SendEmail` na identidade usada. Apps que hoje usam a interface SMTP do SES precisam configurar uma role IAM ou credenciais da API para usar este adaptador. [Credenciais SMTP do SES](https://docs.aws.amazon.com/ses/latest/dg/smtp-credentials.html)

Para ligar a um evento do app, chame no servidor após confirmar a operação no banco.

```ts
import { renderEmail } from '@/lib/email/templates'
import { sendTransactionalEmail } from '@/lib/email/ses'

// APP_CONFIG vem de app.config.ts.
const message = renderEmail(APP_CONFIG, { name: 'welcome', recipientName: user.name ?? undefined })
const messageId = await sendTransactionalEmail(user.email, message)
```

Use uma chave única do evento de negócio para impedir envios duplicados em webhooks e jobs reexecutáveis. O `verify-email` recebe um link HTTPS do próprio app. A rota, o token e a validade desse link pertencem ao app que o consome. A integração fica disponível para chamadas explícitas do backend.

Para fazer um envio real de teste com dados fictícios, use um destinatário autorizado. No sandbox do SES, use um destinatário verificado ou o simulador da AWS.

```bash
npm run email:send-test -- success@simulator.amazonses.com welcome
```

O ID indica aceitação pelo SES. Acompanhe entregas e bounces nos eventos do configuration set configurado. [Identidades verificadas](https://docs.aws.amazon.com/ses/latest/dg/verify-addresses-and-domains.html) · [Credenciais do SDK](https://docs.aws.amazon.com/sdk-for-javascript/v3/developer-guide/setting-credentials-node.html)

## Android

1. Configure `productionUrl` com o site deste app. O WebView Android carrega essa origem HTTPS e a capacidade Tauri permite acesso à ponte nativa nessa origem. O Next roda no servidor e fornece as APIs na mesma origem. Valide login no dispositivo, incluindo o fluxo de navegador externo se usar OAuth.
2. Para Firebase no build Android, cadastre a identidade do app no Firebase, baixe o JSON de cliente e forneça-o como `FIREBASE_GOOGLE_SERVICES_JSON` no ambiente GitHub `android-signing`. Localmente, materialize o mesmo JSON com `npm run secrets -- firebase-file exemplo-prod/FIREBASE_GOOGLE_SERVICES_JSON com.exemplo.app firebase/google-services.json`. A preparação valida o pacote antes de copiar.
3. Gere o keystore de upload por app usando [android-signing](../android-signing/README.md). No ambiente `android-signing`, cadastre `KEYSTORE_BASE64`, `KEY_ALIAS`, `KEYSTORE_PASSWORD` e `KEY_PASSWORD` quando diferente. O job monta os arquivos de assinatura durante a execução e verifica as assinaturas dos dois artefatos.
4. Execute **Android Release** com `publish_internal=false` para obter APK e AAB. Depois de validar o APK no dispositivo e configurar o ambiente `play-release`, o mesmo workflow aceita enviar um rascunho à faixa interna.
5. Para iterar localmente com SDK, Java 17 e Rust, rode `npm run tauri:android:init`, `node scripts/configure-android-project.js` e `npm run tauri:android:dev`. O template empacota ARM64 com target SDK 36 na CI.

## Replicar em apps existentes

Use os nomes atuais no app de origem e mapeie aliases no comando de provisionamento, sem renomear o runtime de uma vez. Importe do ambiente configurado, confira as permissões da credencial e valide em staging antes de trocar produção. Preserve os valores existentes na plataforma até confirmar o primeiro deploy. Em caso de falha, restaure a configuração anterior da plataforma. O starter torna esse fluxo repetível sem acoplar o runtime de produção ao Keychain do Mac.

Referências [Stripe](https://docs.stripe.com/keys), [AbacatePay](https://abacatepay.readme.io/reference/webhooks), [Firebase para Android](https://firebase.google.com/docs/android/setup), [Google Play Developer API](https://developers.google.com/android-publisher/getting_started), [capabilities Tauri](https://v2.tauri.app/security/capabilities/).

## Operação

A rota `GET /api/health` testa o processo e a conexão PostgreSQL. O smoke test consulta essa rota e o manifest com `npm run smoke -- https://app.example.com`. No ambiente GitHub `production`, configure a variável `SMOKE_URL` para executar o teste após solicitar o deploy. O webhook do Coolify inicia o deploy de forma assíncrona. O smoke confirma disponibilidade, mas não comprova qual commit está respondendo.

Para o Compose local, com banco e MinIO saudáveis, rode `scripts/operations/backup.sh /caminho/novo/backup`. A cópia contém o dump PostgreSQL e os objetos atuais do bucket. Mantenha backups protegidos e fora do host. Para restaurar, inicie um banco e bucket vazios e rode `scripts/operations/restore-empty.sh /caminho/backup`. Se uma restauração falhar pela metade, descarte apenas os destinos de restauração e reinicie com destinos vazios. O backup de objetos cobre os conteúdos atuais. Versionamento, políticas e metadados S3 exigem procedimento específico antes de uso em produção.

## Planos e cotas

`consumeQuota(userId, feature, plans)`, em `src/lib/access`, resolve assinaturas ativas pelo `planId` e aplica o plano `free` por padrão. Cada app deve definir os IDs reais dos planos, nomes dos recursos e limites. Um valor inteiro limita operações por mês UTC, zero bloqueia, e `null` permite uso ilimitado. Chame no backend depois de autenticar e antes de executar o recurso. A operação incrementa o contador atomicamente e retorna `allowed`. Para operações que possam falhar ou ser repetidas, o app precisa de um fluxo transacional e idempotente específico para seu trabalho.
