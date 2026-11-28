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

  const android = {
    build: { beforeBuildCommand: 'npm run build:tauri', frontendDist: '../mobile-shell' },
    app: {
      windows: [{ label: 'main', title: name, url: site.href }],
      security: {
        capabilities: [{
          identifier: 'android-app',
          windows: ['main'],
          local: false,
          remote: { urls: [site.origin + '/**'] },
          permissions: [
            'core:event:default', 'deep-link:default', 'iap:default', 'os:default',
            'notification:default',
            { identifier: 'opener:allow-open-url', allow: [{ url: 'market://*' }] },
          ],
        }],
      },
    },
  }
  writeFileSync('src-tauri/tauri.android.conf.json', JSON.stringify(android, null, 2) + '\n')
} else if (action === 'firebase') {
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

  const source = 'firebase/google-services.json'
  if (!existsSync(source)) {
    console.log('Firebase Android desativado. Arquivo de cliente ausente.')
    process.exit(0)
  }
  const json = readFileSync(source, 'utf8')
  validateFirebaseConfig(json, packageName)
  const changes = [
    [`${root}/build.gradle.kts`, /dependencies\s*\{/, 'classpath("com.google.gms:google-services:4.4.2")'],
    [`${app}/build.gradle.kts`, /plugins\s*\{/, 'id("com.google.gms.google-services")'],
    [`${app}/build.gradle.kts`, /dependencies\s*\{/, 'implementation("com.google.firebase:firebase-messaging:24.1.0")'],
  ]
  for (const [file, anchor, line] of changes) {
    const content = readFileSync(file, 'utf8')
    if (content.includes(line)) continue
    if (!anchor.test(content)) throw new Error('Estrutura Gradle não reconhecida: ' + file)
    writeFileSync(file, content.replace(anchor, match => match + '\n    ' + line))
  }
  writeFileSync(`${app}/google-services.json`, json, { mode: 0o600 })
} else {
  throw new Error('Use package, prepare ou firebase')
}
