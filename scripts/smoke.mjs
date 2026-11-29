const origin = process.argv[2]
if (!origin) throw new Error('Informe a URL da aplicação')
const base = new URL(origin)
if (!['http:', 'https:'].includes(base.protocol) || base.username || base.password) throw new Error('URL inválida')
for (const path of ['/api/health', '/manifest.webmanifest']) {
  const response = await fetch(new URL(path, base), { signal: AbortSignal.timeout(10000), redirect: 'error' })
  if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`)
  const body = await response.json()
  if (path === '/api/health' && body.status !== 'ok') throw new Error('Health indisponível')
  if (path === '/manifest.webmanifest' && !body.name) throw new Error('Manifest inválido')
}
console.log('Health e manifest responderam corretamente.')
