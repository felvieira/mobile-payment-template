// Carregado no processo do Next: desvia as chamadas aos provedores para o servidor falso.
import crypto from 'node:crypto'
import http from 'node:http'
import https from 'node:https'
import { syncBuiltinESMExports } from 'node:module'

const port = process.env.MOCK_PORT
const HOSTS = /^(openrouter\.ai|queue\.fal\.run|api\.higgsfield\.ai|api\.magnific\.com|cdn\.teste\.dev|api\.stripe\.com|api\.mercadopago\.com|api\.abacatepay\.com|api\.storekit(-sandbox)?\.(itunes\.)?apple\.com|.*\.googleapis\.com)$/

const realFetch = globalThis.fetch
globalThis.fetch = (input, init) => {
  const url = new URL(input instanceof Request ? input.url : input)
  if (!HOSTS.test(url.hostname)) return realFetch(input, init)
  const target = `http://127.0.0.1:${port}/${url.hostname}${url.pathname}${url.search}`
  return realFetch(input instanceof Request ? new Request(target, input) : target, init)
}

const realRequest = https.request
https.request = (...args) => {
  const options = typeof args[0] === 'string' || args[0] instanceof URL ? { ...args[1] } : args[0]
  const url = typeof args[0] === 'string' || args[0] instanceof URL ? new URL(args[0]) : null
  const host = url?.hostname ?? options.host ?? options.hostname
  if (!HOSTS.test(host)) return realRequest(...args)
  const path = url ? url.pathname + url.search : options.path
  return http.request(
    { method: options.method, headers: options.headers, host: '127.0.0.1', port, path: `/${host}${path}` },
    args.findLast((arg) => typeof arg === 'function')
  )
}

// Troca a raiz da Apple pela raiz de teste; o resto da verificação continua o real.
const RealCertificate = crypto.X509Certificate
crypto.X509Certificate = class extends RealCertificate {
  constructor(input) {
    const certificate = new RealCertificate(input)
    super(certificate.subject.includes('CN=Apple Root CA - G3') ? Buffer.from(process.env.TEST_APPLE_ROOT, 'base64') : input)
  }
}
syncBuiltinESMExports()
