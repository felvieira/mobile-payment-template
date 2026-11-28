# Tauri Android

The Android WebView loads the HTTPS origin from `app.config.ts`. The Next.js server serves its pages and APIs from that origin. Android IPC is scoped to the configured origin and app window. Existing IAP CORS headers support older clients during migration.

```sh
npm run tauri:android:init
node scripts/configure-android-project.js
npm run tauri:android:build -- --target aarch64 --apk --aab
```

The preparation command syncs the package, launcher name and deep link. The integration command applies launcher icons and checks that the optional Firebase client JSON matches the generated Android package before enabling the Firebase Gradle plugin. Server and release service account JSONs have their own runtime and CI inputs.

## Rust plugins (`src-tauri/Cargo.toml`)

```toml
tauri-plugin-iap = "0.6"           # Google Play Billing — used by src/lib/payments/iap.ts
tauri-plugin-notification = "2"    # Local notifications — used by src/lib/notifications/local.ts
tauri-plugin-deep-link = "2"       # Deep links for Stripe/OAuth redirects
tauri-plugin-shell = "2"           # Open external URLs
tauri-plugin-opener = "2"
tauri-plugin-log = "2"
```

## Platform detection

```ts
// src/lib/platform.ts
export function isTauri(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window
}

export async function getPlatform(): Promise<'web' | 'android' | 'ios' | 'desktop'> {
  if (!isTauri()) return 'web'
  const { type } = await import('@tauri-apps/plugin-os')
  const t = await type()
  if (t === 'android') return 'android'
  if (t === 'ios') return 'ios'
  return 'desktop'
}
```

Use `isTauri()` for synchronous guards. Use `getPlatform()` when you need Android vs desktop.

**Always use dynamic imports** for `@tauri-apps/*` to avoid SSR crashes:
```ts
// WRONG — crashes on server-side render
import { sendNotification } from '@tauri-apps/plugin-notification'

// CORRECT
const { sendNotification } = await import('@tauri-apps/plugin-notification')
```


See the [starter guide](../starter-kit.md) for setup, signing and publication.
