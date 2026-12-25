import { after, NextResponse } from 'next/server'
import { z } from 'zod'
import { APP_CONFIG } from '../../../../../app.config'
import { createRun, publicRun, submitRun } from '@/lib/ai'
import { aiRoute, spend } from '@/lib/ai/route'
import { parseBody } from '@/lib/api-middleware'

const aspectRatio = z.enum(['1:1', '16:9', '9:16', '4:3', '3:4']).optional()
const imageUrl = z.url({ protocol: /^https$/ }).max(2000).optional()

const schema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('image'), prompt: z.string().min(1).max(4000), aspectRatio, imageUrl }),
  z.object({
    kind: z.literal('video'),
    prompt: z.string().min(1).max(4000),
    aspectRatio,
    imageUrl,
    durationSeconds: z.number().int().min(4).max(10).default(5),
  }),
  z.object({
    kind: z.literal('speech'),
    prompt: z.string().min(1).max(4000),
    voice: z.string().regex(/^[\w-]{1,64}$/).default(APP_CONFIG.ai.voice),
  }),
])

export const POST = aiRoute(async (req, userId) => {
  const body = await parseBody(req, schema)
  if ('error' in body) return body.error
  const { kind, ...input } = body.data
  await spend(req, userId, `ai_${kind}`)
  const run = await createRun(kind, input, userId)
  after(() => submitRun(run.id))
  return NextResponse.json(await publicRun(run), { status: 202 })
})
