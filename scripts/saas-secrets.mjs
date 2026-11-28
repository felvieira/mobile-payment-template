import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { parseEnv } from 'node:util'
import { brotliCompressSync, brotliDecompressSync } from 'node:zlib'
import { normalizeSecret, secretAliases, validateFirebaseConfig } from './secret-inputs.mjs'

const service = 'com.felvieira.saas-starter'
const envPattern = /^[A-Z][A-Z0-9_]+$/
const encodedPrefix = 'starter-kc-v1:'

function keychain(args, input) {
  if (process.platform !== 'darwin') throw new Error('Este comando usa o Acesso às Chaves do macOS')
  return spawnSync('/usr/bin/security', args, { input, encoding: 'utf8', maxBuffer: 1024 * 1024 })
}

function validateRef(ref = '') {
  if (!/^[a-z0-9][a-z0-9._-]*\/[A-Z][A-Z0-9_]+$/.test(ref)) {
    throw new Error('Use a referência perfil/NOME_DA_VARIAVEL')
  }
  const [profile, name] = ref.split('/')
  if (profile === 'shared' && name !== 'PLAY_STORE_SERVICE_ACCOUNT_JSON') {
    throw new Error('O perfil shared é reservado ao publicador Google Play')
  }
  return name
}

function lookup(ref) {
  validateRef(ref)
  return keychain(['find-generic-password', '-s', service, '-a', ref, '-w'])
}

function read(ref) {
  const result = lookup(ref)
  if (result.status !== 0) throw new Error(`Credencial indisponível: ${ref}`)
  const value = result.stdout.replace(/\r?\n$/, '')
  if (!value.startsWith(encodedPrefix)) return value
  try {
    return brotliDecompressSync(Buffer.from(value.slice(encodedPrefix.length), 'base64url'), { maxOutputLength: 128 * 1024 }).toString('utf8')
  } catch {
    throw new Error(`Registro inválido no Keychain: ${ref}`)
  }
}

function put(ref, value) {
  const normalized = normalizeSecret(validateRef(ref), value)
  const existing = lookup(ref)
  if (existing.status === 0) {
    if (read(ref) !== normalized) throw new Error(`Valor diferente já armazenado em ${ref}`)
    console.log(`${ref}: já presente`)
    return
  }
  if (existing.status !== 44) throw new Error(`Falha ao consultar Keychain para ${ref}`)
  // The interactive CLI only accepts a fixed-size line. Compress JSON to fit without argv exposure.
  const encoded = encodedPrefix + brotliCompressSync(normalized).toString('base64url')
  const command = `add-generic-password -s ${service} -a ${ref} -w ${encoded}\n`
  if (Buffer.byteLength(command) > 3900) throw new Error(`Entrada grande demais para o Keychain: ${ref}`)
  keychain(['-i', '-q'], command)
  if (read(ref) !== normalized) throw new Error(`Falha ao verificar a gravação de ${ref}`)
  console.log(`${ref}: armazenado`)
}

function importEnv([file, profile, ...sources]) {
  if (!file || !profile || !sources.length) throw new Error('Informe arquivo, perfil e nomes de origem')
  const env = parseEnv(readFileSync(resolve(file), 'utf8'))
  const entries = sources.map(source => {
    if (!envPattern.test(source) || !Object.hasOwn(env, source)) throw new Error('Variável de origem ausente ou inválida')
    const name = secretAliases[source] || source
    const ref = `${profile}/${name}`
    validateRef(ref)
    return [ref, normalizeSecret(name, env[source])]
  })
  for (const [ref, value] of entries) put(ref, value)
}

function run(args) {
  const separator = args.indexOf('--')
  if (separator < 1 || !args[separator + 1]) throw new Error('Use VAR=perfil/CHAVE -- comando')
  const env = { ...process.env }
  for (const binding of args.slice(0, separator)) {
    const [name, ref, extra] = binding.split('=')
    if (!envPattern.test(name) || extra !== undefined) throw new Error('Use VAR=perfil/CHAVE')
    env[name] = read(ref)
  }
  const result = spawnSync(args[separator + 1], args.slice(separator + 2), { env, stdio: 'inherit' })
  if (result.error) throw new Error('Falha ao executar o comando')
  return result.status ?? 1
}

function profile([name, ...args]) {
  const file = join(homedir(), '.config', 'saas-starter', 'production-profiles.json')
  if (!existsSync(file)) throw new Error('Catálogo local de perfis indisponível')
  const { profiles } = JSON.parse(readFileSync(file, 'utf8'))
  if (!name) {
    for (const profileName of Object.keys(profiles).sort()) console.log(profileName)
    return
  }
  if (!Object.hasOwn(profiles, name)) throw new Error('Perfil ausente no catálogo local')
  const bindings = profiles[name]
  const separator = args.indexOf('--')
  if (!args.length) {
    for (const [key, ref] of Object.entries(bindings)) console.log(`${key}=${ref}`)
    return
  }
  if (separator < 1) throw new Error('Use profile NOME VARIAVEL -- comando')
  const selected = args.slice(0, separator).map(name => {
    if (!Object.hasOwn(bindings, name)) throw new Error('Chave ausente no perfil')
    return `${name}=${bindings[name]}`
  })
  return run([...selected, ...args.slice(separator)])
}

function firebaseFile([ref, packageName, filename]) {
  if (validateRef(ref) !== 'FIREBASE_GOOGLE_SERVICES_JSON' || !packageName || !filename) {
    throw new Error('Informe perfil/FIREBASE_GOOGLE_SERVICES_JSON, pacote e destino')
  }
  const value = read(ref)
  validateFirebaseConfig(value, packageName)
  const target = resolve(filename)
  if (existsSync(target) && normalizeSecret('FIREBASE_GOOGLE_SERVICES_JSON', readFileSync(target, 'utf8')) === value) return
  mkdirSync(dirname(target), { recursive: true })
  writeFileSync(target, value + '\n', { flag: 'wx', mode: 0o600 })
  console.log('Configuração Firebase materializada')
}

const [action, ...args] = process.argv.slice(2)
try {
  if (action === 'put' && !process.stdin.isTTY) {
    let value = ''
    process.stdin.setEncoding('utf8')
    for await (const chunk of process.stdin) {
      value += chunk
      if (value.length > 128 * 1024) throw new Error('Entrada grande demais')
    }
    put(args[0], value)
  }
  else if (action === 'import-env') importEnv(args)
  else if (action === 'with') process.exitCode = run(args)
  else if (action === 'profile') process.exitCode = profile(args)
  else if (action === 'firebase-file') firebaseFile(args)
  else if (action === 'check' && args.length) {
    for (const ref of args) {
      read(ref)
      console.log(`${ref}: presente`)
    }
  } else throw new Error('Comandos: put (via stdin), import-env, check, firebase-file, with, profile')
} catch (error) {
  console.error(error.code ? `Falha de sistema: ${error.code}` : error.message)
  process.exitCode = 1
}
