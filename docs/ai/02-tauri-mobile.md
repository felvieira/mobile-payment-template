# Android e iOS

A WebView abre `productionUrl`. As permissões nativas valem só para essa origem e são geradas por `scripts/mobile-config.mjs`.

## Android

```sh
npm run tauri:android:init
npm run tauri:android:build -- --target aarch64 --apk --aab
```

O `init` também fixa o SDK 36, copia os ícones, liga o toque em push na `MainActivity` e, se existir `firebase/google-services.json`, ativa o Firebase. A pasta `src-tauri/gen` não vai para o Git: tudo que precisa durar fica no script.

## iOS

```sh
npm run tauri:ios:init
npm run tauri:ios:build:sim
```

Requer Xcode e CocoaPods. Para aparelho e App Store, defina `APPLE_DEVELOPMENT_TEAM`. Informe `NEXT_PUBLIC_GOOGLE_IOS_CLIENT_ID` antes do `init`, porque o ID vira o esquema de retorno do login.

Fora do iOS por enquanto: push e origem da instalação.

Antes de enviar à App Store, resolva no app final: outra opção de login junto do Google (diretriz 4.8), exclusão de conta (5.1.1), links de termos e privacidade na tela de assinatura (3.1.2) e recursos além do site embrulhado (4.2).

## Plugins

| Plugin | Origem | Uso |
|---|---|---|
| `tauri-plugin-iap` | crates.io | Google Play Billing 8 e StoreKit 2 |
| `tauri-plugin-google-auth` | crates.io | Seletor de contas Google |
| `fcm` | `src-tauri/plugins/fcm` | Token e toque em push, só Android |
| `install-referrer` | `src-tauri/plugins/install-referrer` | Campanha da instalação, só Android |

Importe `@tauri-apps/*` e as APIs dos plugins com `await import(...)` depois de checar `getPlatform()`. O mesmo código roda no servidor e no navegador.

A campanha (`utm_*`) é gravada uma vez no usuário por `/api/attribution`. O plugin também devolve o `gclid`, que o app não envia: identificador de anúncio exige consentimento.
