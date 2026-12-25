import NextAuth from 'next-auth'
import Credentials from 'next-auth/providers/credentials'
import Google from 'next-auth/providers/google'
import { OAuth2Client } from 'google-auth-library'
import { prisma } from '@/lib/db'

const googleClient = new OAuth2Client()

export const { handlers, auth, signIn, signOut } = NextAuth({
  trustHost: true,
  session: { strategy: 'jwt' },
  providers: [
    Google({
      clientId: process.env.GOOGLE_CLIENT_ID,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET,
    }),
    // Login nativo: o app envia o ID token obtido pelo tauri-plugin-google-auth.
    Credentials({
      id: 'google-native',
      credentials: { idToken: {} },
      async authorize({ idToken }) {
        const audience = [process.env.GOOGLE_CLIENT_ID, process.env.NEXT_PUBLIC_GOOGLE_IOS_CLIENT_ID].filter(
          (id): id is string => !!id
        )
        if (typeof idToken !== 'string' || audience.length === 0) return null
        const ticket = await googleClient.verifyIdToken({ idToken, audience }).catch(() => null)
        const payload = ticket?.getPayload()
        if (!payload?.email || !payload.email_verified) return null
        return { email: payload.email, name: payload.name, image: payload.picture }
      },
    }),
  ],
  callbacks: {
    signIn: ({ account, profile }) => account?.provider !== 'google' || profile?.email_verified === true,
    async jwt({ token, user }) {
      // Sem adapter o Auth.js gera um ID novo a cada login. O ID estável vem do banco.
      if (user?.email) {
        const email = user.email.toLowerCase()
        const profile = { name: user.name, image: user.image }
        const row = await prisma.user.upsert({ where: { email }, create: { email, ...profile }, update: profile })
        token.sub = row.id
        token.email = email
      }
      return token
    },
    session({ session, token }) {
      if (token.sub) session.user.id = token.sub
      return session
    },
  },
})

/** Usuário da sessão, já com ID e e-mail garantidos. */
export async function getSessionUser(): Promise<{ id: string; email: string } | null> {
  const user = (await auth())?.user
  return user?.id && user.email ? { id: user.id, email: user.email } : null
}
