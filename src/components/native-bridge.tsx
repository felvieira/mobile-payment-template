'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { ensurePermission } from '@/lib/notifications/local'
import { getPlatform } from '@/lib/platform'

const post = (url: string, body: unknown) =>
  fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })

/** Liga o app Android logado ao push e registra a origem da instalação. Não faz nada na web. */
export function NativeBridge() {
  const router = useRouter()

  useEffect(() => {
    let active = true
    const listeners: { unregister: () => Promise<void> }[] = []

    // Só caminhos do próprio app: a URL vem de fora.
    const open = (url?: string | null) => {
      if (active && url?.startsWith('/') && !url.startsWith('//')) router.push(url)
    }
    const register = (token: string) => post('/api/notifications/register', { token })

    async function connect() {
      if ((await getPlatform()) !== 'android') return
      const { addPluginListener, invoke } = await import('@tauri-apps/api/core')
      open((await invoke<{ url: string | null }>('plugin:fcm|get_launch_url')).url)
      listeners.push(await addPluginListener<{ url: string }>('fcm', 'pushOpened', ({ url }) => open(url)))

      const session = await fetch('/api/auth/session').then((res) => res.json())
      if (!session?.user) return

      if (!localStorage.getItem('install-referrer-sent')) {
        const { utmSource, utmMedium, utmCampaign } = await invoke<Record<string, string | null>>(
          'plugin:install-referrer|get_install_referrer'
        )
        const res = await post('/api/attribution', { utmSource, utmMedium, utmCampaign })
        if (res.ok) localStorage.setItem('install-referrer-sent', '1')
      }

      if (!(await ensurePermission())) return
      const { token } = await invoke<{ token: string | null }>('plugin:fcm|get_token')
      if (!token) return
      await register(token)
      listeners.push(await addPluginListener<{ token: string }>('fcm', 'tokenRefresh', (event) => void register(event.token)))
    }

    connect().catch((error) => console.warn('[NativeBridge]', error))
    return () => {
      active = false
      listeners.forEach((listener) => void listener.unregister())
    }
  }, [router])

  return null
}
