import { execFileSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import sharp from 'sharp'

const [source, background = '#171717'] = process.argv.slice(2)
if (!source || !/^#[0-9a-f]{6}$/i.test(background)) {
  console.error('Uso: npm run icons -- imagem-quadrada.png "#171717"')
  process.exit(1)
}
const image = sharp(resolve(source))
const { width, height, format } = await image.metadata()
if (format !== 'png' || width !== height || width < 512) {
  throw new Error('Forneça um PNG quadrado de pelo menos 512 px. Use 1024 px para a App Store.')
}
const temp = mkdtempSync(join(tmpdir(), 'starter-icons-'))
try {
  const original = join(temp, 'source.png')
  copyFileSync(source, original)
  mkdirSync('public/icons', { recursive: true })
  mkdirSync('store-assets', { recursive: true })
  for (const [size, file] of [
    [192, 'public/icons/icon-192.png'],
    [512, 'public/icons/icon-512.png'],
    [180, 'public/icons/apple-touch-icon.png'],
  ]) {
    await sharp(original).resize(size, size).png().toFile(file)
  }
  const inner = await sharp(original).resize(288, 288).png().toBuffer()
  await sharp({ create: { width: 512, height: 512, channels: 3, background } })
    .composite([{ input: inner }]).png().toFile('public/icons/maskable-512.png')
  const playIcon = sharp(original).resize(512, 512).ensureAlpha()
  const pngOptions = { compressionLevel: 9 }
  let playPng = await playIcon.clone().png(pngOptions).toBuffer()
  if (playPng.length > 1024 * 1024) {
    const indexed = await playIcon.png({ palette: true, colours: 256 }).toBuffer()
    playPng = await sharp(indexed).ensureAlpha().png(pngOptions).toBuffer()
  }
  if (playPng.length > 1024 * 1024) throw new Error('Ícone do Play passou de 1 MiB')
  writeFileSync('store-assets/google-play-512.png', playPng)
  await sharp(original).resize(1024, 1024).flatten({ background }).png()
    .toFile('store-assets/app-store-1024.png')
  execFileSync(process.execPath, [
    resolve('node_modules/@tauri-apps/cli/tauri.js'), 'icon', original, '--ios-color', background,
  ], { stdio: 'inherit' })
  copyFileSync('src-tauri/icons/icon.ico', 'src/app/favicon.ico')
} finally {
  rmSync(temp, { recursive: true, force: true })
}
