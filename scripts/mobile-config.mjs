import { cpSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { APP_CONFIG } from '../app.config.ts'
import { validateFirebaseConfig } from './secret-inputs.mjs'

const { packageName, deepLinkScheme: scheme, name, productionUrl } = APP_CONFIG
if (!/^[a-z][a-z0-9]*(\.[a-z][a-z0-9]*){1,}$/.test(packageName)) throw new Error('Pacote Android inválido')
if (!/^[a-z][a-z0-9+.-]+$/.test(scheme)) throw new Error('Esquema inválido de deep link')
const site = new URL(productionUrl)
if (site.protocol !== 'https:' || site.username || site.password || site.pathname !== '/' || site.search || site.hash) {
  throw new Error('productionUrl deve ser a origem HTTPS própria do app')
}

const [action] = process.argv.slice(2)
if (action === 'package') {
  console.log(packageName)
} else if (action === 'prepare') {
  const baseFile = 'src-tauri/tauri.conf.json'
  const base = JSON.parse(readFileSync(baseFile, 'utf8'))
  base.identifier = packageName
  base.productName = name
  base.app.windows[0].title = name
  delete base.plugins.deepLink
  base.plugins['deep-link'] = { mobile: [{ scheme: [scheme], appLink: false }] }
  writeFileSync(baseFile, JSON.stringify(base, null, 2) + '\n')

  // O app abre o site em produção; só essa origem fala com os plugins nativos.
  const mobile = (identifier, permissions) => ({
    app: {
      windows: [{ label: 'main', title: name, url: site.href }],
      security: {
        capabilities: [{
          identifier,
          windows: ['main'],
          local: false,
          remote: { urls: [site.origin + '/**'] },
          permissions: [
            'core:event:default', 'deep-link:default', 'os:default', 'notification:default', 'google-auth:default',
            ...permissions,
          ],
        }],
      },
    },
  })
  const write = (file, value) => writeFileSync(file, JSON.stringify(value, null, 2) + '\n')
  write('src-tauri/tauri.android.conf.json', mobile('android-app', [
    'iap:default', 'fcm:default', 'install-referrer:default',
    { identifier: 'opener:allow-open-url', allow: [{ url: 'market://*' }] },
  ]))
  write('src-tauri/tauri.ios.conf.json', {
    ...mobile('ios-app', ['iap:default']),
    bundle: { iOS: { minimumSystemVersion: '15.0' } },
  })

  // O retorno do login Google no iPhone usa o ID do cliente iOS invertido como esquema.
  const iosClientId = process.env.NEXT_PUBLIC_GOOGLE_IOS_CLIENT_ID
  if (iosClientId && !/^[\w-]+\.apps\.googleusercontent\.com$/.test(iosClientId)) {
    throw new Error('NEXT_PUBLIC_GOOGLE_IOS_CLIENT_ID inválido')
  }
  const schemes = [scheme, ...(iosClientId ? [iosClientId.split('.').reverse().join('.')] : [])]
  writeFileSync('src-tauri/Info.ios.plist', `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleURLTypes</key>
  <array>
${schemes.map(value => `    <dict><key>CFBundleURLSchemes</key><array><string>${value}</string></array></dict>`).join('\n')}
  </array>
  <key>ITSAppUsesNonExemptEncryption</key>
  <false/>
</dict>
</plist>
`)
} else if (action === 'android') {
  const root = 'src-tauri/gen/android'
  const app = `${root}/app`
  const icons = 'src-tauri/icons/android'
  const gradlePath = `${app}/build.gradle.kts`
  if (!existsSync(gradlePath)) throw new Error('Rode npm run tauri:android:init primeiro')
  const sdkSetting = /^(\s*)(compileSdk|targetSdk)\s*=\s*\d+/gm
  const gradle = readFileSync(gradlePath, 'utf8')
  if ([...gradle.matchAll(sdkSetting)].length !== 2) throw new Error('SDK Android não identificado no Gradle')
  // Match the SDK installed in the Android builder.
  writeFileSync(gradlePath, gradle.replace(sdkSetting, '$1$2 = 36'))
  if (existsSync(icons)) cpSync(icons, `${app}/src/main/res`, { recursive: true })

  // Toque em push com o app já aberto chega por onNewIntent.
  const activityPath = `${app}/src/main/java/${packageName.replaceAll('.', '/')}/MainActivity.kt`
  const activity = readFileSync(activityPath, 'utf8')
  if (!activity.includes('onNewIntent')) {
    if (!/\}\s*$/.test(activity)) throw new Error('MainActivity.kt não reconhecida')
    writeFileSync(activityPath, activity.replace(/\}\s*$/, `
  override fun onNewIntent(intent: android.content.Intent) {
    super.onNewIntent(intent)
    app.tauri.fcm.FcmPlugin.instance?.handleNewIntent(intent)
  }
}
`))
  }

  const source = 'firebase/google-services.json'
  if (!existsSync(source)) {
    console.log('Push desativado: firebase/google-services.json ausente.')
    process.exit(0)
  }
  const json = readFileSync(source, 'utf8')
  validateFirebaseConfig(json, packageName)
  const changes = [
    [`${root}/build.gradle.kts`, /dependencies\s*\{/, 'classpath("com.google.gms:google-services:4.4.2")'],
    [`${app}/build.gradle.kts`, /plugins\s*\{/, 'id("com.google.gms.google-services")'],
  ]
  for (const [file, anchor, line] of changes) {
    const content = readFileSync(file, 'utf8')
    if (content.includes(line)) continue
    if (!anchor.test(content)) throw new Error('Estrutura Gradle não reconhecida: ' + file)
    writeFileSync(file, content.replace(anchor, match => match + '\n    ' + line))
  }
  writeFileSync(`${app}/google-services.json`, json, { mode: 0o600 })
} else {
  throw new Error('Use package, prepare ou android')
}
