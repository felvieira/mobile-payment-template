import { notFound } from 'next/navigation'
import { auth } from '@/lib/auth'
import { isAdmin } from '@/lib/auth/admin'
import { Sandbox } from './_components/Sandbox'

export default async function SandboxPage() {
  // Em produção o sandbox mostra a configuração dos provedores, então fica só para admin.
  if (process.env.NODE_ENV === 'production' && !isAdmin((await auth())?.user?.email)) notFound()
  return <Sandbox />
}
