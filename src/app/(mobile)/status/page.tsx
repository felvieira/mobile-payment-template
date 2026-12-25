import Link from 'next/link'
import { GoogleSignIn } from '@/components/google-sign-in'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { PROVIDER_LABELS } from '@/constants'
import { getSessionUser } from '@/lib/auth'
import { findActiveSubscription } from '@/lib/subscriptions'
import { formatDate } from '@/utils/formatters'
import { ManageSubscription } from './manage-subscription'

export default async function StatusPage() {
  const user = await getSessionUser()
  const sub = user && (await findActiveSubscription(user.id))

  return (
    <main className="mx-auto min-h-screen max-w-md p-6">
      <Card>
        <CardHeader>
          <CardTitle>Sua assinatura</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {!user ? (
            <GoogleSignIn callbackUrl="/status" />
          ) : sub ? (
            <>
              <p>Plano {sub.planId === 'annual' ? 'anual' : 'mensal'} pelo {PROVIDER_LABELS[sub.provider]}.</p>
              {sub.currentPeriodEnd && (
                <p className="text-sm text-muted-foreground">
                  {sub.cancelAtPeriodEnd ? 'Acesso até' : 'Próxima renovação por volta de'} {formatDate(sub.currentPeriodEnd)}.
                </p>
              )}
              {!sub.cancelAtPeriodEnd && <ManageSubscription provider={sub.provider} />}
            </>
          ) : (
            <>
              <p>Nenhuma assinatura ativa. Se você acabou de pagar, a confirmação pode levar alguns minutos.</p>
              <Button asChild className="w-full"><Link href="/paywall">Ver planos</Link></Button>
            </>
          )}
        </CardContent>
      </Card>
    </main>
  )
}
