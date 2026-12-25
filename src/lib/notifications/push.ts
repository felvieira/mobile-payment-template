import { cert, getApps, initializeApp, type ServiceAccount } from 'firebase-admin/app'
import { getMessaging } from 'firebase-admin/messaging'
import { prisma } from '@/lib/db'

function messaging() {
  if (getApps().length === 0) {
    const json = process.env.FCM_SERVICE_ACCOUNT_JSON
    if (!json) throw new Error('FCM_SERVICE_ACCOUNT_JSON não configurada')
    initializeApp({ credential: cert(JSON.parse(json) as ServiceAccount) })
  }
  return getMessaging()
}

/** Envia para todos os aparelhos do usuário e esquece os que desinstalaram o app. */
export async function sendPushToUser(
  userId: string,
  message: { title: string; body: string; url?: string }
): Promise<number> {
  const devices = await prisma.deviceToken.findMany({ where: { userId } })
  let sent = 0
  for (const { token } of devices) {
    try {
      // Só dados: o plugin nativo monta a notificação e guarda a URL do toque.
      await messaging().send({
        token,
        data: { title: message.title, body: message.body, ...(message.url && { url: message.url }) },
        android: { priority: 'high' },
      })
      sent++
    } catch (error) {
      const code = (error as { code?: string }).code
      if (code !== 'messaging/registration-token-not-registered') throw error
      await prisma.deviceToken.deleteMany({ where: { token } })
    }
  }
  return sent
}
