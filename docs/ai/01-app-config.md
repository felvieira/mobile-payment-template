# Criar um app novo

1. Edite `app.config.ts`. `packageName` precisa ser único e usar só letras minúsculas, números e pontos. `productionUrl` é a origem HTTPS que o app nativo abre.
2. Rode `npm run build:tauri`. O comando copia nome, pacote e deep link para os arquivos do Tauri e gera as permissões de Android e iOS.
3. Copie `.env.example` para `.env.local` e preencha. Os comentários indicam o que é por conta e o que é por app.
4. Crie no provedor o que é por app:

| Item | Onde |
|---|---|
| Cliente OAuth Web, Android e iOS | Google Cloud, Credenciais |
| Assinaturas com os IDs de `app.config.ts` | Play Console, Monetização |
| Conta de serviço com acesso a pedidos e dados financeiros | Play Console, Acesso à API |
| Assinaturas com os mesmos IDs e chave de Compra no app | App Store Connect |
| Preços recorrentes e webhook | Stripe |
| Webhook v2 | AbacatePay |
| Webhook com os tópicos Pagamentos e Planos e assinaturas | Mercado Pago |
| Projeto Firebase, se usar push | Firebase Console |

`pricing` é o valor cobrado no PIX e no Mercado Pago. Na Stripe e nas lojas vale o preço cadastrado lá, então mantenha todos iguais.
