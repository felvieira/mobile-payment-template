'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import type { PaymentProvider } from '@/types'
import { APP_CONFIG } from '../../../../app.config'

const PLAY_URL = `https://play.google.com/store/account/subscriptions?package=${APP_CONFIG.packageName}`

export function ManageSubscription({ provider }: { provider: PaymentProvider }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  if (provider === 'GOOGLE_PLAY') {
    return <Button asChild variant="outline" className="w-full"><a href={PLAY_URL}>Gerenciar na Google Play</a></Button>
  }

  async function cancel() {
    if (!window.confirm('Cancelar a renovação? Você mantém o acesso até o fim do período pago.')) return
    setBusy(true)
    const res = await fetch('/api/subscriptions/cancel', { method: 'POST' }).catch(() => null)
    if (res?.ok) return window.location.reload()
    setError('Não foi possível cancelar. Tente de novo.')
    setBusy(false)
  }

  return (
    <div className="space-y-2">
      <Button variant="outline" className="w-full" disabled={busy} onClick={cancel}>Cancelar renovação</Button>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </div>
  )
}
