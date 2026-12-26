# Chaves de pagamento

Conferido na documentação oficial em 26/12/2026.

## Teste comum, produção por app

Neste Mac, as chaves de **teste** ficam em `~/.config/pagamentos/dev.env`, com cópia no repositório privado `felvieira/pagamentos-segredos`:

```bash
set -a; . "$HOME/.config/pagamentos/dev.env"; set +a
npm run pay:keys
npm run dev
```

Chave de **produção** movimenta dinheiro de um produto. Ela fica só em `~/.config/<projeto>/prod.env` e no ambiente do Coolify. Nunca a coloque no arquivo comum, no repositório do código ou em variável `NEXT_PUBLIC_`/`VITE_` (exceto as chaves publicáveis, feitas para o navegador).

## Conferir

```bash
npm run pay:keys
```

Só faz consultas, sem criar cobranças e sem mostrar valores. Falha quando uma chave é recusada ou quando uma chave real aparece em ambiente de teste. Para conferir produção:

```bash
set -a; . "$HOME/.config/<projeto>/prod.env"; set +a
npm run pay:keys
```

O pacote usado para Google Play e App Store é o `packageName` de `app.config.ts`.

## Criar cada chave

### Stripe

1. Abra [dashboard.stripe.com/test/apikeys](https://dashboard.stripe.com/test/apikeys). Para produção, saia do modo de teste.
2. Copie a chave publicável (`pk_...`) para `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`.
3. Crie ou copie a chave secreta (`sk_...`) para `STRIPE_SECRET_KEY`. Em produção, prefira uma [chave restrita](https://docs.stripe.com/keys) por app.
4. `STRIPE_WEBHOOK_SECRET` e os `price_...` são de cada app.

### Mercado Pago

1. Abra o [painel de aplicações](https://www.mercadopago.com.br/developers/panel/app) e crie ou escolha o app.
2. Para teste, use um [usuário de teste](https://www.mercadopago.com.br/developers/pt/docs/your-integrations/test/accounts) do tipo vendedor. O token dele começa com `APP_USR-`, igual ao de produção; o `pay:keys` diferencia pela conta.
3. Preencha `MERCADOPAGO_QA_ACCESS_TOKEN` e `NEXT_PUBLIC_MERCADOPAGO_QA_PUBLIC_KEY`, sempre do mesmo app.
4. `MERCADOPAGO_WEBHOOK_SECRET` é de cada app.

### AbacatePay (PIX)

1. No [dashboard](https://app.abacatepay.com), ligue o **Modo Teste** para criar uma chave de teste (`abc_dev_...`).
2. Vá em **Integração → API → Nova chave**. A conta precisa ter verificação em duas etapas.
3. Escolha a **API v2**. Para o template: `TRANSPARENT:CREATE`, `TRANSPARENT:READ` e `STORE:READ`. As permissões não podem ser editadas depois.
4. Copie na hora: a chave aparece uma vez. Preencha `ABACATE_PAY_DEV_API_KEY`.

Detalhes: [Chaves de API e permissões](https://docs.abacatepay.com/pages/comecar/chaves-de-api).

### Google Play

Não existe chave de teste: a conta de serviço enxerga os dados reais. Ela não vai para o arquivo comum.

1. Ative a Google Play Developer API e crie uma conta de serviço, seguindo o [guia oficial](https://developers.google.com/android-publisher/getting_started).
2. Na [Play Console](https://play.google.com/console), convide o e-mail da conta de serviço e dê acesso **só aos apps que ela precisa**.
3. Grave o JSON em uma linha em `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON`, no `prod.env` do app.

Compra de teste usa os testadores de licença da Play Console, com a mesma conta de serviço.

### App Store

A mesma chave vale para Sandbox e produção. Ela não vai para o arquivo comum.

1. Em [App Store Connect](https://appstoreconnect.apple.com/access/integrations/api/subs), abra **Users and Access → Integrations → In-App Purchase** e gere a chave.
2. Baixe o `.p8` na hora: o download é único.
3. Preencha `APP_STORE_ISSUER_ID`, `APP_STORE_KEY_ID` e `APP_STORE_PRIVATE_KEY`. `APP_STORE_APP_ID` é de cada app.

Passo a passo: [Creating API keys](https://developer.apple.com/documentation/appstoreserverapi/creating-api-keys-to-authorize-api-requests).
