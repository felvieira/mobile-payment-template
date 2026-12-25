import { APP_CONFIG } from '../../../app.config'

const bearer = (key: string) => ({ Authorization: `Bearer ${key}` })
const keyAuth = (key: string) => ({ Authorization: `Key ${key}` })

const PROVIDERS = {
  openrouter: { base: 'https://openrouter.ai/api/v1', env: 'OPENROUTER_API_KEY', auth: bearer },
  openai: { base: 'https://api.openai.com/v1', env: 'OPENAI_API_KEY', auth: bearer },
  groq: { base: 'https://api.groq.com/openai/v1', env: 'GROQ_API_KEY', auth: bearer },
  /** Ollama, LM Studio, LocalAI ou outro servidor compatível com a OpenAI. */
  local: { base: '', env: 'AI_LOCAL_API_KEY', auth: bearer },
  fal: { base: 'https://queue.fal.run', env: 'FAL_KEY', auth: keyAuth },
  higgsfield: { base: 'https://api.higgsfield.ai', env: 'HIGGSFIELD_API_KEY', auth: keyAuth },
  magnific: { base: 'https://api.magnific.com/v1/ai', env: 'MAGNIFIC_API_KEY', auth: (key: string) => ({ 'x-magnific-api-key': key }) },
  elevenlabs: { base: 'https://api.elevenlabs.io/v1', env: 'ELEVENLABS_API_KEY', auth: (key: string) => ({ 'xi-api-key': key }) },
}

export type Provider = keyof typeof PROVIDERS
/** "provedor:modelo", por exemplo "openrouter:openai/gpt-6-luna" ou "local:qwen3-vl:4b". */
export type ModelRef = `${Provider}:${string}`
export type ModelRole = keyof typeof APP_CONFIG.ai.models

type AiErrorCode = 'not_configured' | 'auth' | 'credits' | 'rate_limit' | 'rejected' | 'unavailable' | 'quota'

const MESSAGES: Record<AiErrorCode, string> = {
  not_configured: 'Este recurso de IA não está configurado.',
  auth: 'O provedor de IA recusou a credencial do app.',
  credits: 'O provedor de IA está sem saldo.',
  rate_limit: 'Muitos pedidos agora. Tente de novo em instantes.',
  rejected: 'O provedor de IA recusou este pedido.',
  unavailable: 'O provedor de IA não respondeu. Tente de novo.',
  quota: 'Você atingiu o limite do seu plano neste mês.',
}

/** `message` pode ser mostrada ao usuário. O detalhe do provedor fica só em `cause`. */
export class AiError extends Error {
  constructor(readonly code: AiErrorCode, detail?: string) {
    super(MESSAGES[code], { cause: detail })
  }
}

export function resolveModels(model: ModelRole | ModelRef): ModelRef[] {
  if (model.includes(':')) return [model as ModelRef]
  const configured = APP_CONFIG.ai.models[model as ModelRole] as ModelRef | readonly ModelRef[]
  return typeof configured === 'string' ? [configured] : [...configured]
}

export function splitRef(ref: ModelRef): { provider: Provider; model: string } {
  const at = ref.indexOf(':')
  const provider = ref.slice(0, at) as Provider
  if (!Object.hasOwn(PROVIDERS, provider)) throw new Error(`Provedor de IA desconhecido em "${ref}"`)
  return { provider, model: ref.slice(at + 1) }
}

export function baseUrl(provider: Provider) {
  if (provider !== 'local') return PROVIDERS[provider].base
  const url = process.env.AI_LOCAL_BASE_URL
  if (!url) throw new AiError('not_configured', 'Falta AI_LOCAL_BASE_URL')
  return url.replace(/\/+$/, '')
}

function codeFor(status: number): AiErrorCode {
  if (status === 401 || status === 403) return 'auth'
  if (status === 402) return 'credits'
  if (status === 429) return 'rate_limit'
  return status >= 500 || status === 408 ? 'unavailable' : 'rejected'
}

export interface Usage {
  prompt_tokens?: number
  completion_tokens?: number
  cost?: number
  is_byok?: boolean
  cost_details?: { upstream_inference_cost?: number | null }
}

/** Com chave própria cadastrada na OpenRouter, o gasto no provedor vem separado da taxa dela. */
export function costOf(usage?: Usage) {
  if (usage?.cost === undefined) return undefined
  return usage.cost + (usage.is_byok ? (usage.cost_details?.upstream_inference_cost ?? 0) : 0)
}

/** Não repete chamadas: um POST de geração sem resposta pode já ter sido cobrado. */
export async function aiFetch(
  provider: Provider,
  path: string,
  { json, timeoutMs = 60_000, ...init }: RequestInit & { json?: unknown; timeoutMs?: number } = {}
): Promise<Response> {
  const { env, auth } = PROVIDERS[provider]
  const url = baseUrl(provider) + path
  const key = process.env[env]
  if (!key && provider !== 'local') throw new AiError('not_configured', `Falta ${env}`)

  const headers = new Headers(init.headers)
  for (const [name, value] of Object.entries(key ? auth(key) : {})) headers.set(name, value)
  if (json !== undefined) headers.set('content-type', 'application/json')

  const timeout = AbortSignal.timeout(timeoutMs)
  let response: Response
  try {
    response = await fetch(url, {
      ...init,
      method: init.method ?? (json === undefined ? 'GET' : 'POST'),
      headers,
      body: json === undefined ? init.body : JSON.stringify(json),
      redirect: init.redirect ?? 'error', // A chave nunca segue para outro endereço.
      signal: init.signal ? AbortSignal.any([init.signal, timeout]) : timeout,
    })
  } catch (error) {
    throw new AiError('unavailable', `${provider}: ${error} ${error instanceof Error ? (error.cause ?? '') : ''}`)
  }
  if (response.ok) return response
  const detail = (await response.text().catch(() => '')).slice(0, 500)
  throw new AiError(codeFor(response.status), `${provider} HTTP ${response.status}: ${detail}`)
}
