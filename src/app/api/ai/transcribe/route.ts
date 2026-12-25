import { NextResponse } from 'next/server'
import { refundQuota } from '@/lib/access'
import { transcribe } from '@/lib/ai'
import { aiRoute, spend } from '@/lib/ai/route'
import { errorResponse } from '@/lib/api-middleware'

const MAX_BYTES = 25 * 1024 * 1024

export const POST = aiRoute(async (req, userId) => {
  // Confere antes de ler o corpo. A folga cobre os campos do formulário.
  const length = Number(req.headers.get('content-length'))
  if (!length || length > MAX_BYTES + 10_000) return errorResponse('Envie um áudio de até 25 MB.', 413, 'TOO_LARGE')
  const file = await req.formData().then((form) => form.get('file'), () => null)
  if (!(file instanceof File) || !/^(audio|video)\//.test(file.type)) {
    return errorResponse('Envie um arquivo de áudio.', 400, 'INVALID_FILE')
  }
  await spend(req, userId, 'ai_transcription')
  try {
    return NextResponse.json({ text: await transcribe(file, { userId }) })
  } catch (error) {
    await refundQuota(userId, 'ai_transcription')
    throw error
  }
})
