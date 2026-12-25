# Banco

PostgreSQL com Prisma 7. O cliente é gerado em `src/generated/prisma`, fora do Git. Importe `prisma` de `@/lib/db` e tipos de `@/generated/prisma/client`.

```sh
npm run db:migrate -- --name minha_mudanca
npm run db:migrate:deploy
```

A CLI lê a URL de `prisma.config.ts`, que usa `DATABASE_URL` do ambiente e não carrega `.env` sozinha. Para usar um arquivo: `node --env-file=.env.local node_modules/prisma/build/index.js migrate dev`.

| Modelo | Conteúdo |
|---|---|
| `User` | Conta e campanha de origem |
| `Product`, `Order`, `Transaction` | Venda avulsa e histórico |
| `Subscription` | Assinatura por provedor, única em `(provider, providerSubId)` |
| `LedgerEntry` | Cobrança de assinatura e valor estornado |
| `IAPReceipt` | Resposta do Google Play |
| `DeviceToken` | Aparelhos para push |
| `UsageCounter` | Cotas mensais |
| `RateLimit` | Limite de requisições por IP |

Valores ficam em centavos.
