# Tech Debt & Follow-ups — payment-hub

> Gerado após auditoria geral (segurança + DRY + arquitetura) em 2026-05-28.
> Os itens CRITICAL e HIGH de segurança já foram corrigidos (commit `fix(security)`).
> A consolidação DRY segura já foi feita (commit `refactor(dry)`).
> Este doc rastreia o que ficou pendente, por que, e como fazer.

---

## 1. Unificação do cliente Abacate Pay (DÍVIDA — risco médio)

### Situação
Existem **3 clientes HTTP** para a API do Abacate Pay, com **2 esquemas de env var**:

| Cliente | Env var | API | Modelo de dados | Consumidores |
|---------|---------|-----|-----------------|--------------|
| `src/lib/abacatepay.ts` (raiz) | `ABACATEPAY_API_KEY` | v1 | `Order` | `/api/payments/pix/{status,webhook,simulate}` |
| `src/lib/payments/abacate.ts` | `ABACATE_PAY_DEV_API_KEY` / `ABACATE_PAY_PROD_API_KEY` | v2 (fallback v1) | `Subscription` | `/api/pix/{create-payment,check-status}` |
| `abacatepay-provider.ts` (inline) | `ABACATEPAY_API_KEY` | v1 | `Order` (via paymentService) | registry → paymentService |

### Por que NÃO foi consolidado agora
Não é código morto — são **dois fluxos de negócio reais e distintos**:
- `/api/payments/pix/*` → **compra avulsa** (one-shot, grava em `Order`, produto específico)
- `/api/pix/*` → **assinatura recorrente** (grava em `Subscription`, plano anual via `APP_CONFIG`, usado pelo paywall mobile `src/app/(mobile)/paywall/page.tsx`)

Unificar mexe no fluxo de pagamento ativo. Sem ambiente de teste com DB + chaves reais rodando, o risco de regressão silenciosa é alto. Por isso foi adiado.

### Como fazer (quando houver tempo + ambiente de teste)
1. **Alinhar env vars primeiro** (passo isolado de baixo risco): escolher UM esquema. Recomendado: manter o multi-env `ABACATE_PAY_DEV_API_KEY` / `ABACATE_PAY_PROD_API_KEY` + `ABACATE_PAY_ENV` (já é o que `.env.example` documenta e o que o sandbox usa). Migrar `abacatepay.ts` e o provider para lê-lo via uma função `getAbacateApiKey()` única.
2. **Criar um cliente único** `src/lib/abacate/client.ts` com: `createPixQrCode`, `checkPixStatus`, `simulatePixPayment`, `validateWebhookSignature` (a versão com `crypto.timingSafeEqual`, não a char-by-char). Uma só API version.
3. **Apontar os 3 consumidores + provider** para o cliente único, **preservando** a decisão de gravar em `Order` (avulso) vs `Subscription` (recorrente) na camada de rota — isso é intencional, não duplicação.
4. **Testar cada rota PIX** com chave dev + simulação antes de remover os arquivos antigos.
5. Deletar `src/lib/abacatepay.ts` e mover/renomear `src/lib/payments/abacate.ts`.

### Gotcha de env var
`/api/payments/pix/webhook` usa `ABACATEPAY_WEBHOOK_SECRET` (sem underscore) e `/api/pix/webhook` usa `ABACATE_PAY_WEBHOOK_SECRET` (com underscore). Alinhar para um só ao consolidar.

---

## 2. Webhooks PIX duplicados (DÍVIDA — ligado ao item 1)

`/api/pix/webhook` e `/api/payments/pix/webhook` são dois handlers para o mesmo provedor.
O gap de **segurança** já foi fechado (ambos agora exigem secret/HMAC em produção, commit `fix(security)`).
Resta a **duplicação estrutural** — consolidar junto com o item 1, roteando ambos por uma única função de processamento (idealmente `paymentService.processWebhook` para o fluxo Order e um equivalente para Subscription).

---

## 3. Rotas legado vs arquitetura oficial (DÍVIDA — organização)

A arquitetura **oficial** é `route → paymentService (@/services) → registry → *-provider`.
Rotas que seguem: `/api/payments/{stripe,mercadopago,pix}/create`, `/quick`, `/google-play/*`.
Rotas legado que reinventam (sem rate-limit, sem Zod, sem logger estruturado): `/api/pix/*`, `/api/subscriptions/*`.

Ao consolidar (item 1), aplicar também: `withErrorHandler`, `checkRateLimit`, `validateBody` (Zod), `logger` com requestId — para uniformizar com as rotas oficiais.

**Gap arquitetural legítimo:** o `paymentService` é Order-only (one-shot). Assinaturas recorrentes (`/api/subscriptions/*`, paywall) não cabem nele hoje. Antes de remover `@/lib/stripe` (usado direto pelas rotas de subscription), criar um caminho de subscription no service/provider OU um módulo explícito `src/lib/stripe-subscriptions.ts`.

---

## 4. Achados de segurança MEDIUM/LOW não corrigidos

Os CRITICAL e HIGH foram corrigidos. Estes ficaram para um segundo passe:

| # | Sev | Item | Arquivo | Fix |
|---|-----|------|---------|-----|
| 16 | MED | CORS wildcard `*` + `Allow-Credentials: true` em IAP | `src/app/api/iap/validate-google-play/route.ts` | Trocar `*` por origin específica do Tauri (`tauri://localhost`) ou remover header de credentials |
| 17 | MED | `/api/payments/quick` aceita `amount` do cliente (price tampering) | `src/app/api/payments/quick/route.ts` + `validations/index.ts` | Exigir auth, documentar como admin-only, ou impor mínimo + rate-limit restrito |
| 18 | MED | Rate limiting in-memory (não funciona multi-instância) | `src/lib/rate-limit.ts` | Migrar para Redis / `@upstash/ratelimit` |
| 19 | MED | IP spoofing via `X-Forwarded-For` no rate limiter | `src/lib/rate-limit.ts` | Confiar só no IP injetado por proxy confiável |
| 20 | MED | RTDN retorna 200 em erro de processamento (Pub/Sub não retenta) | `src/app/api/iap/google-play-rtdn/route.ts` | 500 para erro de infra (retry), 200 só para erro de negócio permanente |
| 22 | LOW | Sem security headers HTTP (CSP, HSTS, X-Frame-Options) | `next.config.ts` | Adicionar `headers()` com a checklist de segurança do Next.js |
| 23 | LOW | `NEXT_PUBLIC_GOOGLE_PLAY_PRODUCT_IDS` usado como allowlist server-side | `src/lib/google-play/subscription-config.ts` | Separar var server-side (`GOOGLE_PLAY_PRODUCT_IDS`) da de display |

---

## 5. Estrutura-alvo (norte da consolidação)

```
src/lib/payment-providers/   ← ÚNICA casa de integração por provider
  base.ts, registry.ts, index.ts
  stripe-provider.ts
  mercadopago-provider.ts
  abacatepay-provider.ts     ← absorve o cliente Abacate único
  google-play-provider.ts    ← já consome google-play/validator unificado ✅
src/lib/mercadopago/         ← já é fonte única do MP ✅
src/lib/google-play/         ← já é fonte única do GP ✅ (validator consolidado)
src/services/payment-service.ts  ← orquestração Order (oficial)
src/lib/stripe-subscriptions.ts  ← (a criar) caminho de subscription recorrente
src/lib/iap-client.ts        ← (renomear payments/iap.ts) wrapper Tauri client-side
```

Já eliminado: `src/lib/{stripe,mercadopago,abacatepay,google-play-validator}.ts` raiz (parcial — abacatepay.ts raiz ainda vive pelo item 1), `src/lib/payments/{stripe,mercadopago,types}.ts` ✅.

---

## Resumo do que já foi feito nesta auditoria

- ✅ Merge das duas branches divergentes (main estava quebrada — UI chamava rotas 404)
- ✅ 5 CRITICAL de segurança corrigidos (webhook MP sem assinatura, simulate gate, subscription auth x3, IAP fallback grátis)
- ✅ ~10 HIGH de segurança (orders/products sem auth, time-safe compares, webhooks PIX, log de credenciais)
- ✅ Código morto removido (3 adapters + 2 libs raiz)
- ✅ Validators Google Play unificados (eliminada lógica de validade divergente)
- ⏳ Cliente Abacate, webhooks PIX, rotas legado → este doc
- ⏳ Security MEDIUM/LOW → este doc
