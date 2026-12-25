// Confere as chaves de IA do ambiente com consultas gratuitas. Nunca mostra valores.
const bearer = (key) => ({ authorization: `Bearer ${key}` })
const PROVIDERS = [
  ['OPENROUTER_API_KEY', 'https://openrouter.ai/api/v1/key', bearer, 'https://openrouter.ai/settings/keys'],
  ['OPENAI_API_KEY', 'https://api.openai.com/v1/models', bearer, 'https://platform.openai.com/api-keys'],
  ['GROQ_API_KEY', 'https://api.groq.com/openai/v1/models', bearer, 'https://console.groq.com/keys'],
  ['FAL_KEY', 'https://api.fal.ai/v1/models?limit=1', (key) => ({ authorization: `Key ${key}` }), 'https://fal.ai/dashboard/keys'],
  ['HIGGSFIELD_API_KEY', 'https://api.higgsfield.ai/models/usage', (key) => ({ authorization: `Key ${key}` }), 'https://console.higgsfield.ai'],
  ['MAGNIFIC_API_KEY', 'https://api.magnific.com/v1/ai/loras', (key) => ({ 'x-magnific-api-key': key }), 'https://www.magnific.com/user/organization/api-keys'],
  ['ELEVENLABS_API_KEY', 'https://api.elevenlabs.io/v1/models', (key) => ({ 'xi-api-key': key }), 'https://elevenlabs.io/app/developers/api-keys'],
]
if (process.env.AI_LOCAL_BASE_URL) {
  PROVIDERS.push(['AI_LOCAL_BASE_URL', `${process.env.AI_LOCAL_BASE_URL.replace(/\/+$/, '')}/models`, () => ({}), 'servidor local'])
}

async function check([name, url, headers, panel]) {
  const key = process.env[name]?.trim()
  if (!key) return `${name}: ausente. Crie em ${panel}`
  try {
    const response = await fetch(url, { headers: headers(key), signal: AbortSignal.timeout(15_000) })
    if (response.status === 401 || response.status === 403) {
      process.exitCode = 1
      return `${name}: recusada (HTTP ${response.status}). Confira em ${panel}`
    }
    if (!response.ok) return `${name}: sem conclusão (HTTP ${response.status})`
    if (name !== 'OPENROUTER_API_KEY') return `${name}: válida`
    const { data } = await response.json()
    return `${name}: válida, ${data.limit === null ? 'SEM limite de gasto' : `restam US$ ${data.limit_remaining}`}`
  } catch (error) {
    return `${name}: sem conclusão (${error.name})`
  }
}

for (const line of await Promise.all(PROVIDERS.map(check))) console.log(line)
