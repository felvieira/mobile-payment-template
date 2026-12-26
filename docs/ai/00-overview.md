# Payment Hub: contexto para agentes

Template Next.js 16 + Tauri 2. O site roda em um servidor e os apps Android e iOS abrem esse mesmo site em uma WebView com acesso a plugins nativos.

| Arquivo | Quando ler |
|---|---|
| [01-app-config.md](01-app-config.md) | Criar um app novo a partir do template |
| [02-tauri-mobile.md](02-tauri-mobile.md) | Android, iOS, plugins e permissões nativas |
| [03-payments.md](03-payments.md) | Pedidos avulsos, assinaturas, webhooks e conciliação |
| [04-iap-google-play.md](04-iap-google-play.md) | Compra pelo Google Play |
| [09-iap-app-store.md](09-iap-app-store.md) | Compra pela App Store |
| [10-ia.md](10-ia.md) | Texto, imagem, vídeo, voz e transcrição com IA |
| [11-chaves-ia.md](11-chaves-ia.md) | Criar e conferir chaves de IA |
| [12-chaves-pagamento.md](12-chaves-pagamento.md) | Criar e conferir chaves de pagamento |
| [05-notifications.md](05-notifications.md) | Push e avisos locais |
| [06-auth.md](06-auth.md) | Login Google na web e no app |
| [07-database.md](07-database.md) | Modelos e migrações |
| [08-ci-cd.md](08-ci-cd.md) | Testes, CI e publicação |

## Regras

1. `app.config.ts` define nome, pacote, domínio, IDs de produto e preços exibidos. Não repita esses valores em variáveis de ambiente.
2. O estado de uma assinatura vem sempre da API do provedor, nunca do corpo do webhook.
3. Só `settleOrder` muda o status de um pedido. Só `findActiveSubscription` decide se há acesso.
4. No Android a venda é só pelo Google Play e no iPhone só pela App Store. O preço exibido no app vem da loja.
5. IA só pelo módulo `src/lib/ai`. O navegador nunca escolhe o modelo.
6. Webhook sem segredo configurado é recusado em produção.
