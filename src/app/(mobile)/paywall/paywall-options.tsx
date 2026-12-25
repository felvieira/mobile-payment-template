'use client'

import { useEffect, useState } from 'react'
import { GoogleSignIn } from '@/components/google-sign-in'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { buySubscription, getStorePrices, restoreSubscription, type StoreAccount } from '@/lib/payments/iap'
import { getPlatform } from '@/lib/platform'
import { formatCurrency } from '@/utils/formatters'
import { APP_CONFIG } from '../../../../app.config'

type Plan = 'monthly' | 'annual'
interface Pix { id: string; brCode: string; brCodeBase64: string; expiresAt: string }

const PLANS: { id: Plan; label: string; period: string }[] = [
  { id: 'monthly', label: 'Mensal', period: 'mês' },
  { id: 'annual', label: 'Anual', period: 'ano' },
]

const PRODUCT_IDS: Record<Plan, string> = {
  monthly: APP_CONFIG.iap.monthlyProductId,
  annual: APP_CONFIG.iap.annualProductId,
}

async function post<T>(url: string, body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body ?? {}),
  })
  const data = await res.json()
  if (!res.ok) throw new Error(data.error || 'Não foi possível concluir')
  return data
}

export function PaywallOptions({ account }: { account?: StoreAccount }) {
  const [platform, setPlatform] = useState<Awaited<ReturnType<typeof getPlatform>>>()
  const [plan, setPlan] = useState<Plan>('annual')
  const [pix, setPix] = useState<Pix>()
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')

  const [storePrices, setStorePrices] = useState<Record<string, string>>({})
  const store = platform === 'android' || platform === 'ios' ? platform : undefined

  useEffect(() => { getPlatform().then(setPlatform) }, [])

  useEffect(() => {
    if (store) getStorePrices(Object.values(PRODUCT_IDS)).then(setStorePrices).catch(() => setMessage('Não foi possível carregar os preços da loja.'))
  }, [store])

  useEffect(() => {
    if (!pix) return
    const timer = setInterval(async () => {
      const res = await fetch(`/api/subscriptions/pix?id=${encodeURIComponent(pix.id)}`).catch(() => null)
      if (!res?.ok) return
      const { status } = await res.json()
      if (status === 'active') window.location.assign('/status')
      if (status === 'expired') {
        setPix(undefined)
        setMessage('O PIX expirou. Gere outro para continuar.')
      }
    }, 5000)
    return () => clearInterval(timer)
  }, [pix])

  async function run(action: () => Promise<void>) {
    setBusy(true)
    setMessage('')
    try {
      await action()
    } catch (error) {
      const text = error instanceof Error ? error.message : String(error)
      if (!/cancel/i.test(text)) setMessage(text)
    } finally {
      setBusy(false)
    }
  }

  const checkout = (provider: 'STRIPE' | 'MERCADOPAGO') =>
    run(async () => {
      const { url } = await post<{ url: string }>('/api/subscriptions/create', { provider, plan })
      window.location.assign(url)
    })

  const finishStore = (action: () => Promise<boolean>, pending: string) =>
    run(async () => {
      if (await action()) window.location.assign('/status')
      else setMessage(pending)
    })

  return (
    <main className="mx-auto min-h-screen max-w-md p-6">
      <Card>
        <CardHeader>
          <CardTitle>{APP_CONFIG.name} Premium</CardTitle>
          <CardDescription>Escolha o plano e a forma de pagamento.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <fieldset className="grid grid-cols-2 gap-3">
            <legend className="sr-only">Plano</legend>
            {PLANS.map(({ id, label, period }) => (
              <label key={id} className="cursor-pointer rounded-lg border p-3 has-checked:border-primary has-checked:bg-accent has-focus-visible:ring-2">
                <input type="radio" name="plan" value={id} checked={plan === id} onChange={() => setPlan(id)} className="sr-only" />
                <span className="block font-medium">{label}</span>
                <span className="text-sm text-muted-foreground">
                  {store ? storePrices[PRODUCT_IDS[id]] ?? '...' : formatCurrency(APP_CONFIG.pricing[id] * 100)} / {period}
                </span>
              </label>
            ))}
          </fieldset>

          {!account ? (
            <GoogleSignIn callbackUrl="/paywall" />
          ) : pix ? (
            <div className="space-y-3 text-center">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={pix.brCodeBase64} alt="QR Code PIX" className="mx-auto size-56" />
              <Button className="w-full" variant="outline" onClick={() => run(async () => {
                await navigator.clipboard.writeText(pix.brCode)
                setMessage('Código copiado')
              })}>
                Copiar código PIX
              </Button>
              <p className="text-sm text-muted-foreground">
                Vence às {new Date(pix.expiresAt).toLocaleTimeString('pt-BR', { timeStyle: 'short' })}. A confirmação aparece aqui.
              </p>
            </div>
          ) : store ? (
            <div className="space-y-2">
              <Button className="w-full" disabled={busy} onClick={() => finishStore(
                () => buySubscription(store, PRODUCT_IDS[plan], account),
                'Pagamento em análise. O acesso é liberado quando a loja confirmar.'
              )}>
                {store === 'ios' ? 'Assinar pela App Store' : 'Assinar pela Google Play'}
              </Button>
              <Button className="w-full" variant="ghost" disabled={busy} onClick={() => finishStore(
                () => restoreSubscription(store),
                'Nenhuma assinatura encontrada nesta conta da loja.'
              )}>
                Restaurar compra
              </Button>
            </div>
          ) : platform && (
            <div className="space-y-2">
              <Button className="w-full" disabled={busy} onClick={() => checkout('STRIPE')}>Cartão de crédito</Button>
              <Button className="w-full" variant="outline" disabled={busy} onClick={() => checkout('MERCADOPAGO')}>Mercado Pago</Button>
              {plan === 'annual' && (
                <Button className="w-full" variant="outline" disabled={busy} onClick={() => run(async () => setPix(await post<Pix>('/api/subscriptions/pix')))}>
                  PIX, sem renovação automática
                </Button>
              )}
            </div>
          )}
          {message && <p role="status" className="text-sm">{message}</p>}
        </CardContent>
      </Card>
    </main>
  )
}
