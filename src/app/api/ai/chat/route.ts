import { z } from 'zod'
import { refundQuota } from '@/lib/access'
import { streamText } from '@/lib/ai'
import { aiRoute, spend } from '@/lib/ai/route'
import { parseBody } from '@/lib/api-middleware'

const schema = z.object({
  // Sem "system": as instruções do app ficam no servidor.
  messages: z
    .array(z.object({ role: z.enum(['user', 'assistant']), content: z.string().min(1).max(20_000) }))
    .min(1)
    .max(50),
})

export const POST = aiRoute(async (req, userId) => {
  const body = await parseBody(req, schema)
  if ('error' in body) return body.error
  await spend(req, userId, 'ai_text')
  try {
    const stream = await streamText({ messages: body.data.messages, userId, signal: req.signal })
    return new Response(stream, { headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' } })
  } catch (error) {
    await refundQuota(userId, 'ai_text')
    throw error
  }
})
