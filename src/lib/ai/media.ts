import type { AiRun, Prisma } from '@/generated/prisma/client'
import { refundQuota } from '@/lib/access'
import { prisma } from '@/lib/db'
import { putObject, signedUrl } from '@/lib/storage'
import { AiError, aiFetch, baseUrl, costOf, resolveModels, splitRef, type ModelRef, type Provider } from './client'

export type MediaKind = 'image' | 'video' | 'speech'
export interface MediaInput {
  prompt?: string
  /** "16:9", "9:16", "1:1"... */
  aspectRatio?: string
  /** Referência da imagem ou primeiro quadro do vídeo. URL https pública. */
  imageUrl?: string
  durationSeconds?: number
  voice?: string
  /** Campos próprios do modelo. Nunca repasse aqui o que vem do cliente. */
  options?: Prisma.InputJsonObject
  /** Magnific: caminho de consulta, quando difere do caminho de envio. */
  statusModel?: string
}

type Media = { url: string } | { bytes: Uint8Array; contentType: string }
type Result =
  | { state: 'pending'; pollPath?: string }
  | { state: 'failed'; reason: string }
  | { state: 'done'; media: Media[]; costUsd?: number }

const MINUTE = 60_000
const SAFE_ID = /^[\w-]{1,200}$/
const DEFAULT_TYPE: Record<string, string> = { image: 'image/png', video: 'video/mp4', speech: 'audio/mpeg' }

/** URLs de mídia nos formatos da fal, Higgsfield e Magnific. */
function mediaIn(body: Record<string, unknown>): Media[] {
  const found = ['images', 'videos', 'generated', 'image', 'video', 'audio'].flatMap((name) => body[name] ?? [])
  return found
    .map((item) => (typeof item === 'string' ? item : (item as { url?: unknown })?.url))
    .filter((url): url is string => typeof url === 'string')
    .map((url) => ({ url }))
}

function done(media: Media[], costUsd?: number): Result {
  return media.length ? { state: 'done', media, costUsd } : { state: 'failed', reason: 'Resposta sem arquivo' }
}

/** Evita ignorar em silêncio um campo que o provedor nomeia de outro jeito. */
function only(provider: Provider, input: MediaInput, allowed: (keyof MediaInput)[]) {
  for (const field of ['aspectRatio', 'imageUrl', 'durationSeconds', 'voice'] as const) {
    if (input[field] !== undefined && !allowed.includes(field)) {
      throw new AiError('rejected', `${provider}: envie "${field}" em options, com o nome usado pelo modelo`)
    }
  }
}

function openAiSize(aspectRatio = '1:1') {
  const [width, height] = aspectRatio.split(':').map(Number)
  if (width / height > 1.15) return '1536x1024'
  return width / height < 0.87 ? '1024x1536' : '1024x1024'
}

async function submitImage(provider: Provider, model: string, input: MediaInput): Promise<Result> {
  only(provider, input, provider === 'openrouter' ? ['aspectRatio', 'imageUrl'] : ['aspectRatio'])
  const shape =
    provider === 'openrouter'
      ? {
          response_format: 'url',
          aspect_ratio: input.aspectRatio,
          input_references: input.imageUrl && [{ type: 'image_url', image_url: { url: input.imageUrl } }],
        }
      : { size: openAiSize(input.aspectRatio), ...(provider === 'local' && { response_format: 'b64_json' }) }
  const response = await aiFetch(provider, '/images/generations', {
    timeoutMs: 5 * MINUTE,
    json: { model, prompt: input.prompt, ...shape, ...input.options },
  })
  const body = await response.json()
  const media = (body.data as { url?: string; b64_json?: string; media_type?: string }[]).flatMap((item): Media[] => {
    if (item.b64_json) return [{ bytes: Buffer.from(item.b64_json, 'base64'), contentType: item.media_type ?? 'image/png' }]
    return item.url ? [{ url: item.url }] : []
  })
  return done(media, costOf(body.usage))
}

async function submitSpeech(provider: Provider, model: string, input: MediaInput): Promise<Result> {
  only(provider, input, ['voice'])
  const response =
    provider === 'elevenlabs'
      ? await aiFetch(provider, `/text-to-speech/${encodeURIComponent(input.voice ?? '')}`, {
          timeoutMs: 3 * MINUTE,
          json: { text: input.prompt, model_id: model, ...input.options },
        })
      : await aiFetch(provider, '/audio/speech', {
          timeoutMs: 3 * MINUTE,
          json: { model, input: input.prompt, voice: input.voice, response_format: 'mp3', ...input.options },
        })
  const bytes = new Uint8Array(await response.arrayBuffer())
  return done(bytes.length ? [{ bytes, contentType: response.headers.get('content-type') ?? '' }] : [])
}

async function submit(run: AiRun, input: MediaInput): Promise<Result> {
  const provider = run.provider as Provider
  const json = { prompt: input.prompt, ...input.options }
  const pathFrom = (id: unknown, build: (id: string) => string): Result => {
    if (typeof id !== 'string' || !SAFE_ID.test(id)) throw new AiError('unavailable', `${provider} não devolveu o ID`)
    return { state: 'pending', pollPath: build(id) }
  }

  if (provider === 'fal') {
    only(provider, input, ['aspectRatio', 'durationSeconds'])
    const response = await aiFetch(provider, `/${run.model}`, {
      json: { aspect_ratio: input.aspectRatio, duration: input.durationSeconds, ...json },
    })
    const url = new URL((await response.json()).response_url)
    if (url.origin !== baseUrl('fal')) throw new AiError('unavailable', 'fal devolveu um endereço de fila inesperado')
    return { state: 'pending', pollPath: url.pathname }
  }
  if (provider === 'higgsfield') {
    only(provider, input, ['aspectRatio', 'durationSeconds'])
    const response = await aiFetch(provider, `/${run.model}`, {
      headers: { 'Idempotency-Key': run.id },
      json: { aspect_ratio: input.aspectRatio, duration: input.durationSeconds, ...json },
    })
    return pathFrom((await response.json()).request_id, (id) => `/requests/${id}/status`)
  }
  if (provider === 'magnific') {
    only(provider, input, [])
    const body = await (await aiFetch(provider, `/${run.model}`, { json })).json()
    return pathFrom((body.data ?? body).task_id, (id) => `/${input.statusModel ?? run.model}/${id}`)
  }
  if (run.kind === 'speech') return submitSpeech(provider, run.model, input)
  if (run.kind === 'image') return submitImage(provider, run.model, input)

  if (provider !== 'openrouter') throw new AiError('not_configured', `${provider} não gera vídeo`)
  only(provider, input, ['aspectRatio', 'imageUrl', 'durationSeconds'])
  const response = await aiFetch(provider, '/videos', {
    json: {
      model: run.model,
      aspect_ratio: input.aspectRatio,
      duration: input.durationSeconds,
      frame_images: input.imageUrl && [
        { type: 'image_url', image_url: { url: input.imageUrl }, frame_type: 'first_frame' },
      ],
      ...json,
    },
  })
  return pathFrom((await response.json()).id, (id) => `/videos/${id}`)
}

async function poll(run: AiRun, pollPath: string): Promise<Result> {
  const provider = run.provider as Provider
  const read = async (path: string) => (await aiFetch(provider, path, { timeoutMs: 30_000 })).json()

  if (provider === 'fal') {
    const status = await read(`${pollPath}/status`)
    if (status.status !== 'COMPLETED') return { state: 'pending' }
    if (status.error) return { state: 'failed', reason: String(status.error) }
    return done(mediaIn(await read(pollPath)))
  }
  const body = await read(pollPath)
  const task = provider === 'magnific' ? (body.data ?? body) : body
  const status = String(task.status).toLowerCase()
  if (['failed', 'nsfw', 'canceled', 'cancelled', 'expired'].includes(status)) {
    return { state: 'failed', reason: `${status} ${JSON.stringify(task.error ?? '')}` }
  }
  if (status !== 'completed') return { state: 'pending' }
  if (provider !== 'openrouter') return done(mediaIn(task))
  return done((task.unsigned_urls ?? []).map((url: string) => ({ url })), costOf(task.usage))
}

// shortcut: o arquivo passa inteiro pela memória. Troque por upload em partes para vídeos de centenas de MB.
async function download(run: AiRun, media: Media) {
  if ('bytes' in media) return media
  const provider = run.provider as Provider
  const base = baseUrl(provider)
  const timeoutMs = 2 * MINUTE
  // Só o próprio provedor recebe a chave. A OpenRouter redireciona para o arquivo e o fetch remove a
  // Authorization ao trocar de domínio. Os demais links já vêm assinados.
  const response = media.url.startsWith(`${base}/`)
    ? await aiFetch(provider, media.url.slice(base.length), { timeoutMs, redirect: 'follow' })
    : await fetch(media.url, { signal: AbortSignal.timeout(timeoutMs) })
  if (!response.ok) throw new AiError('unavailable', `Download HTTP ${response.status}`)
  return { bytes: new Uint8Array(await response.arrayBuffer()), contentType: response.headers.get('content-type') ?? '' }
}

async function fail(run: AiRun, reason: unknown) {
  console.error(`[IA] ${run.kind} ${run.id} falhou:`, reason)
  const { count } = await prisma.aiRun.updateMany({
    where: { id: run.id, status: { in: ['queued', 'processing'] } },
    data: { status: 'failed', error: String(reason).slice(0, 500) },
  })
  if (count && run.userId) await refundQuota(run.userId, `ai_${run.kind}`, run.createdAt)
}

/** Copia para o nosso bucket: os links dos provedores vencem, na Magnific em 30 minutos. */
async function settle(run: AiRun, result: Result) {
  if (result.state === 'failed') return fail(run, result.reason)
  if (result.state === 'pending') {
    if (result.pollPath) await prisma.aiRun.update({ where: { id: run.id }, data: { pollPath: result.pollPath } })
    return
  }
  const outputs: string[] = []
  for (const [index, item] of result.media.entries()) {
    const { bytes, contentType } = await download(run, item)
    const type = /^(image|video|audio)\//.test(contentType) ? contentType.split(';')[0] : DEFAULT_TYPE[run.kind]
    const key = `ai/${run.id}/${index}.${type.split('/')[1].replace('+xml', '').replace('mpeg', 'mp3')}`
    await putObject(key, bytes, type)
    outputs.push(key)
  }
  await prisma.aiRun.updateMany({
    where: { id: run.id, status: 'processing' },
    data: { status: 'completed', outputs, costUsd: result.costUsd },
  })
}

/** Registra o pedido. Quem chama executa `submitRun(id)` depois de responder ao usuário. */
export async function createRun(kind: MediaKind, { model, ...input }: MediaInput & { model?: ModelRef }, userId?: string) {
  const [ref] = resolveModels(model ?? kind)
  return prisma.aiRun.create({
    data: { kind, ...splitRef(ref), userId, status: 'queued', input: input as Prisma.InputJsonObject },
  })
}

export async function submitRun(id: string) {
  // Só um processo passa daqui, então o pedido é enviado e cobrado uma vez.
  const { count } = await prisma.aiRun.updateMany({ where: { id, status: 'queued' }, data: { status: 'processing' } })
  if (!count) return
  const run = await prisma.aiRun.findUniqueOrThrow({ where: { id } })
  try {
    await settle(run, await submit(run, run.input as MediaInput))
  } catch (error) {
    await fail(run, error instanceof AiError ? error.cause : error)
  }
}

/** Avança um pedido em andamento. Usado pela consulta do usuário e pelo cron. */
export async function refreshRun(run: AiRun): Promise<AiRun> {
  const idle = Date.now() - run.updatedAt.getTime()
  if (run.status === 'queued' && idle > MINUTE) await submitRun(run.id)
  else if (run.status === 'processing' && Date.now() - run.createdAt.getTime() > 24 * 60 * MINUTE) {
    await fail(run, 'Sem resultado em 24 horas')
  } else if (run.status === 'processing' && run.pollPath) {
    try {
      await settle(run, await poll(run, run.pollPath))
    } catch (error) {
      const reason = error instanceof AiError ? error.cause : error
      if (error instanceof AiError && error.code === 'rejected') await fail(run, reason)
      // Falha de rede ou de armazenamento: a próxima consulta tenta de novo.
      else console.warn(`[IA] consulta de ${run.id}:`, reason)
    }
  } else if (run.status === 'processing' && idle > 15 * MINUTE) {
    await fail(run, 'Interrompido durante o envio. O provedor pode ter cobrado.')
  } else return run
  return prisma.aiRun.findUniqueOrThrow({ where: { id: run.id } })
}

export async function publicRun(run: AiRun) {
  return {
    id: run.id,
    kind: run.kind,
    status: run.status,
    urls: await Promise.all(run.outputs.map((key) => signedUrl(key))),
    error: run.status === 'failed' ? 'Não foi possível gerar. Seu limite não foi descontado.' : null,
  }
}
