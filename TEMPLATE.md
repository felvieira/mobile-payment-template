Para novos clones, siga o [guia do starter](docs/starter-kit.md) para Docker, PWA, ícones, credenciais e Android.

# Template — How to replicate this into a new mobile app

> This file is read by AI assistants to replicate the payment, IAP, notification, and CI setup into a new app. Keep it accurate and machine-readable.

## What this repo provides

- **Web app** (Next.js 16 SSR): admin panel, checkout pages
- **Android app** (Tauri 2): paywall with Google Play IAP, native notifications, deep links
- **Payments**:
  - Stripe (web — hosted checkout, subscription)
  - MercadoPago (web — pre-approval)
  - Abacate Pay PIX (web — transparent QR code)
  - Google Play IAP (Android only — `tauri-plugin-iap`)
- **Notifications**: Tauri local (`tauri-plugin-notification`) + FCM push (Firebase Admin)
- **Auth**: NextAuth v5 with Google OAuth
- **CI/CD**: GitHub Actions builds signed APK/AAB and supports an explicit Play internal draft and web deploy

## Configure a new app

Follow the [starter guide](docs/starter-kit.md). Set the identity and public HTTPS origin in `app.config.ts`, create the app-specific webhook endpoints, OAuth redirects and store products, then generate icons. Load authorized application credentials from the local catalog or provision them in the deployment environment.

## File map (where each feature lives)

| Feature | File(s) |
|---------|---------|
| Per-app config | `app.config.ts` |
| Stripe adapter | `src/lib/stripe.ts` |
| MercadoPago adapter | `src/lib/mercadopago/` |
| Abacate PIX adapter | `src/lib/payments/abacate.ts` |
| IAP client (Tauri) | `src/lib/payments/iap.ts` |
| Stripe webhook | `src/app/api/payments/stripe/webhook/route.ts` |
| MercadoPago webhook | `src/app/api/payments/mercadopago/webhook/route.ts` |
| PIX create/check/webhook | `src/app/api/pix/` |
| IAP validation | `src/app/api/iap/validate-google-play/route.ts` |
| RTDN (Google Play realtime) | `src/app/api/iap/google-play-rtdn/route.ts` |
| FCM push (server) | `src/lib/notifications/push.ts` |
| Local notification (Tauri) | `src/lib/notifications/local.ts` |
| Push send endpoint | `src/app/api/notifications/send/route.ts` |
| Platform detection | `src/lib/platform.ts` |
| Paywall page | `src/app/(mobile)/paywall/page.tsx` |
| Status page | `src/app/(mobile)/status/page.tsx` |
| Auth (NextAuth) | `src/lib/auth/index.ts` |
| Prisma client | `src/lib/db.ts` |
| Prisma schema | `prisma/schema.prisma` |
| Tauri Rust source | `src-tauri/src/` |
| Tauri config | `src-tauri/tauri.conf.json` |
| Android CI | `.github/workflows/android-release.yml` |
| Web deploy (Coolify) | `.github/workflows/deploy-web.yml` |
| Keystore generator | `android-signing/generate-keystore.sh` |
| Android project integration | `scripts/configure-android-project.js` |

## Prerequisites

- Node.js 22.18 or newer and Docker Compose 2.24 or newer.
- Android Studio, Java 17, target SDK 36 and Rust stable for local Android builds.
- A project URL, app-specific Firebase client configuration when using FCM, and upload signing credentials per Android package.
