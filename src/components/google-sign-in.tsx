'use client'

import { useState } from 'react'
import { signIn } from 'next-auth/react'
import { Button } from '@/components/ui/button'
import { getPlatform } from '@/lib/platform'

/** No navegador usa o OAuth por redirecionamento; no app usa o seletor de contas do sistema. */
export function GoogleSignIn({ callbackUrl }: { callbackUrl: string }) {
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  async function handleClick() {
    setLoading(true)
    setError('')
    try {
      const platform = await getPlatform()
      if (platform === 'web') {
        await signIn('google', { redirectTo: callbackUrl })
        return
      }
      const clientId =
        platform === 'ios'
          ? process.env.NEXT_PUBLIC_GOOGLE_IOS_CLIENT_ID
          : process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID
      if (!clientId) throw new Error('Login com Google não configurado neste app')
      const { signIn: nativeSignIn } = await import('@choochmeque/tauri-plugin-google-auth-api')
      const { idToken } = await nativeSignIn({ clientId, scopes: ['openid', 'email', 'profile'] })
      const result = await signIn('google-native', { idToken, redirect: false })
      if (result?.error) throw new Error('O Google não confirmou esta conta')
      window.location.assign(callbackUrl)
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : String(cause)
      if (!/cancel/i.test(message)) setError(message)
      setLoading(false)
    }
  }

  return (
    <div className="space-y-2">
      <Button className="w-full" onClick={handleClick} disabled={loading}>
        {loading ? 'Conectando...' : 'Entrar com Google'}
      </Button>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </div>
  )
}
