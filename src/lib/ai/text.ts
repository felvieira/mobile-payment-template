import { z } from 'zod'
import { prisma } from '@/lib/db'
import { AiError, aiFetch, costOf, resolveModels, splitRef, type ModelRef, type ModelRole, type Provider, type Usage } from './client'

type Part = { type: 'text'; text: string } | { type: 'image_url'; image_url: { url: string } }
export interface Message {
  role: 'system' | 'user' | 'assistant'
  content: string | Part[]
}
interface TextOptions {
  messages: Message[]
  userId?: string
  model?: ModelRole | ModelRef
  maxTokens?: number
  signal?: AbortSignal
  /** Parâmetros próprios do modelo, como temperature ou tools. */
  options?: Record<string, unknown>
}

const TIMEOUT = 180_000

function record(kind: string, ref: ModelRef, userId?: string, usage?: Usage) {
  const { provider, model } = splitRef(ref)
  return prisma.aiRun.create({
    data: {
      kind, provider, model, userId,
      status: 'completed',
      inputTokens: usage?.prompt_tokens,
      outputTokens: usage?.completion_tokens,
      costUsd: costOf(usage),
    },
  })
}

/** Tenta os modelos em ordem. Pedido recusado não passa adiante: falharia igual no próximo. */
async function withFallback<T>(model: ModelRole | ModelRef, run: (provider: Provider, model: string) => Promise<T>) {
  const refs = resolveModels(model)
  for (const [index, ref] of refs.entries()) {
    try {
      const { provider, model: id } = splitRef(ref)
      return { ref, result: await run(provider, id) }
    } catch (error) {
      if (!(error instanceof AiError) || error.code === 'rejected' || index === refs.length - 1) throw error
      console.warn(`[IA] ${ref} falhou, tentando o próximo:`, error.cause)
    }
  }
  throw new AiError('not_configured', `Nenhum modelo em "${model}"`)
}

function chat({ messages, maxTokens = 2048, signal, options }: TextOptions, extra: Record<string, unknown>) {
  return (provider: Provider, model: string) =>
    aiFetch(provider, '/chat/completions', {
      signal,
      timeoutMs: TIMEOUT,
      json: {
        model,
        messages,
        [provider === 'openai' ? 'max_completion_tokens' : 'max_tokens']: maxTokens,
        ...options,
        ...extra,
      },
    })
}

async function complete(input: TextOptions, extra: Record<string, unknown>) {
  const { ref, result } = await withFallback(input.model ?? 'fast', chat(input, extra))
  const body = await result.json()
  await record('text', ref, input.userId, body.usage)
  const text = body.choices?.[0]?.message?.content
  if (typeof text !== 'string' || !text) throw new AiError('unavailable', `${ref} respondeu sem texto`)
  return text
}

export const generateText = (input: TextOptions) => complete(input, {})

/** Resposta validada pelo schema Zod. Com OpenAI, todo campo do schema precisa ser obrigatório. */
export async function generateObject<T>(input: TextOptions & { schema: z.ZodType<T> }): Promise<T> {
  const text = await complete(input, {
    response_format: {
      type: 'json_schema',
      json_schema: { name: 'resposta', strict: true, schema: z.toJSONSchema(input.schema) },
    },
  })
  try {
    return input.schema.parse(JSON.parse(text))
  } catch (error) {
    throw new AiError('unavailable', `JSON fora do schema: ${error}`)
  }
}

/** Texto puro em partes, igual para todos os provedores. */
export async function streamText(input: TextOptions): Promise<ReadableStream<Uint8Array>> {
  const abort = new AbortController()
  const signal = input.signal ? AbortSignal.any([input.signal, abort.signal]) : abort.signal
  const { ref, result } = await withFallback(
    input.model ?? 'fast',
    chat({ ...input, signal }, { stream: true, stream_options: { include_usage: true } })
  )

  async function* deltas() {
    let usage: Usage | undefined
    let buffer = ''
    const decoder = new TextDecoder()
    const encoder = new TextEncoder()
    try {
      for await (const chunk of result.body as unknown as AsyncIterable<Uint8Array>) {
        buffer += decoder.decode(chunk, { stream: true })
        const lines = buffer.split('\n')
        buffer = lines.pop() ?? ''
        for (const line of lines) {
          if (!line.startsWith('data:') || line.includes('[DONE]')) continue
          const event = JSON.parse(line.slice(5))
          if (event.error) throw new AiError('unavailable', JSON.stringify(event.error).slice(0, 500))
          usage = event.usage ?? usage
          const text = event.choices?.[0]?.delta?.content
          if (text) yield encoder.encode(text)
        }
      }
    } finally {
      // Também roda quando o usuário fecha a tela no meio da resposta.
      abort.abort()
      await record('text', ref, input.userId, usage)
    }
  }

  const iterator = deltas()
  return new ReadableStream({
    async pull(controller) {
      try {
        const { done, value } = await iterator.next()
        if (done) controller.close()
        else controller.enqueue(value)
      } catch (error) {
        console.error('[IA] resposta interrompida:', error)
        controller.error(error)
      }
    },
    async cancel() {
      abort.abort()
      await iterator.return(undefined)
    },
  })
}

/** Trocar de modelo de embedding invalida os vetores já gravados, então aqui não há reserva. */
export async function embed(input: string[], userId?: string): Promise<number[][]> {
  const [ref] = resolveModels('embedding')
  const { provider, model } = splitRef(ref)
  const body = await (await aiFetch(provider, '/embeddings', { json: { model, input } })).json()
  await record('embedding', ref, userId, body.usage)
  return (body.data as { index: number; embedding: number[] }[])
    .sort((a, b) => a.index - b.index)
    .map((item) => item.embedding)
}

export async function transcribe(file: File, { userId, language }: { userId?: string; language?: string } = {}) {
  const { ref, result } = await withFallback('transcription', (provider, model) => {
    const form = new FormData()
    form.set('model', model)
    form.set('file', file, file.name || 'audio.webm')
    if (language) form.set('language', language)
    return aiFetch(provider, '/audio/transcriptions', { method: 'POST', body: form, timeoutMs: TIMEOUT })
  })
  const body = await result.json()
  await record('transcription', ref, userId, body.usage)
  return String(body.text ?? '')
}
