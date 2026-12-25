Para novos clones, siga o [guia do starter](docs/starter-kit.md) para Docker, PWA, ícones, credenciais e Android.

# Template — How to replicate this into a new mobile app

> This file is read by AI assistants to replicate the payment, IAP, notification, and CI setup into a new app. Keep it accurate and machine-readable.

## What this repo provides

- **Web app** (Next.js 16 SSR): admin panel, checkout pages
- **Android app** (Tauri 2): paywall with Google Play IAP, native notifications, deep links
- **Payments**:
  - Stripe (web, hosted checkout, subscriptions and one-time orders)
  - Mercado Pago (web, pre-approval subscriptions and one-time orders)
  - AbacatePay PIX (web, transparent QR code, API v2)
  - Google Play IAP (Android only, `tauri-plugin-iap`)
  - App Store (iOS only, StoreKit 2 through the same plugin)
- **iOS app** (Tauri 2): login and subscriptions, no push yet
- **Reconciliation**: daily jobs for Stripe, Mercado Pago, Google Play and App Store plus a ledger of charges and refunds
- **Notifications**: Tauri local + FCM push on Android
- **Auth**: Auth.js v5 with Google, redirect on the web and native account picker in the apps
- **AI gateway**: text, image, video, speech and transcription through one module, with plan quotas, cost records and private storage
- **CI/CD**: GitHub Actions builds signed APK/AAB and supports an explicit Play internal draft and web deploy

## Configure a new app

Follow the [starter guide](docs/starter-kit.md). Set the identity and public HTTPS origin in `app.config.ts`, create the app-specific webhook endpoints, OAuth redirects and store products, then generate icons. Load authorized application credentials from the local catalog or provision them in the deployment environment.

## File map (where each feature lives)

| Feature | File(s) |
|---------|---------|
| Per-app config | `app.config.ts` |
| Order status changes | `src/lib/orders.ts` |
| Access check, plans and ledger | `src/lib/subscriptions.ts` |
| Quotas per plan | `src/lib/access/index.ts` |
| Stripe | `src/lib/stripe.ts` |
| Mercado Pago | `src/lib/mercadopago/` |
| AbacatePay PIX | `src/lib/abacatepay.ts` |
| Google Play | `src/lib/google-play/index.ts`, client in `src/lib/payments/iap.ts` |
| App Store | `src/lib/app-store/index.ts` |
| Webhooks | `src/app/api/payments/*/webhook/`, `src/app/api/iap/google-play-rtdn/` |
| Daily reconciliation | `src/app/api/cron/` |
| AI gateway | `src/lib/ai/`, models and quotas in `app.config.ts`, guide in `docs/ai/10-ia.md` |
| File storage | `src/lib/storage.ts` |
| Push | `src/lib/notifications/push.ts`, client in `src/components/native-bridge.tsx` |
| Auth | `src/lib/auth/index.ts`, `src/components/google-sign-in.tsx` |
| Paywall and status | `src/app/(mobile)/` |
| Database | `prisma/schema.prisma`, `prisma.config.ts`, `src/lib/db.ts` |
| Native plugins | `src-tauri/plugins/` |
| Native config and permissions | `scripts/mobile-config.mjs` |
| Integration tests | `tests/integration/` |
| CI | `.github/workflows/` |
| Upload keystore | `android-signing/generate-keystore.sh` |

## Prerequisites

- Node.js 22.18 or newer and Docker Compose 2.24 or newer.
- Android Studio, Java 17, target SDK 36 and Rust stable for local Android builds.
- A project URL, app-specific Firebase client configuration when using FCM, and upload signing credentials per Android package.
