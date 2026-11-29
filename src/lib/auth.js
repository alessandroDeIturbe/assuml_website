// src/lib/auth.js
import NextAuth from 'next-auth'
import CredentialsProvider from 'next-auth/providers/credentials'
import GoogleProvider from 'next-auth/providers/google'
import { PrismaAdapter } from '@auth/prisma-adapter'
import { prisma } from './prisma'
import bcrypt from 'bcryptjs'
import { reserve, succeed, clientIp } from './ratelimit'
import { authLogArgs } from './logguard'

// Domini istituzionali ammessi per Google Sign-In
const ALLOWED_DOMAINS  = ['conservatorio.ch', 'assuml.ch']
const ADMIN_EMAIL      = 'studenti@conservatorio.ch'

// Bypass di sviluppo: richiede ENTRAMBI NODE_ENV=development e ALLOW_DEV_LOGIN=1 (mai per sola NODE_ENV).
export const DEV_LOGIN = process.env.NODE_ENV === 'development' && process.env.ALLOW_DEV_LOGIN === '1'

// Unico criterio admin: User.role === 'ADMIN' in DB, riletto ogni ROLE_REFRESH_SECONDS (revoca effettiva).
// ADMIN_EMAIL serve solo a creare il primo admin alla prima registrazione (events.createUser) e in migrazione.
export const isAdminSession = (s) => s?.user?.role === 'ADMIN'
const ROLE_REFRESH_MS = (Number(process.env.ROLE_REFRESH_SECONDS) || 300) * 1000

export const authOptions = {
  adapter:   PrismaAdapter(prisma),
  session:   { strategy: 'jwt' },
  // BUG-7 FIX: trustHost richiesto quando Next.js usa porta diversa da NEXTAUTH_URL
  // (es. :3001 invece di :3000 se la porta è occupata). Senza questo il cookie PKCE
  // non viene trovato al callback Google → InvalidCheck: pkceCodeVerifier
  trustHost: true,
  // log senza stack: [auth][error] <tipo> <messaggio breve> | causa: <causa breve> (la causa rende diagnosticabili DB/rete: CallbackRouteError da solo non dice nulla).
  // Caratteri di controllo -> spazio (nessuna riga iniettabile). Budget per classe e tetto giornaliero: lib/logguard.js (installato da instrumentation.js).
  logger: {
    error: (e) => console.error(...authLogArgs(e)),
    warn:  (code) => console.warn('[auth][warn]', String(code).replace(/[\u0000-\u001f\u007f]/g, ' ').slice(0, 100)),
    debug: () => {},
  },
  providers: [
    GoogleProvider({
      clientId:     process.env.GOOGLE_CLIENT_ID,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET,
    }),
    CredentialsProvider({
      name: 'Email',
      credentials: {
        email:    { label: 'Email',    type: 'email' },
        password: { label: 'Password', type: 'password' },
      },
      async authorize({ email, password }, req) {
        if (typeof email !== 'string' || typeof password !== 'string' || !email || !password) return null
        if (email.length > 254 || password.length > 1024 || /[\u0000-\u001f\u007f]/.test(email) || password.includes('\u0000')) return null   // lunghezza e caratteri di controllo (NUL farebbe fallire Postgres 22021) PRIMA di limiter/DB/bcrypt   // PRIMA di limiter, DB e bcrypt: nessuna memoria/CPU per input enormi (RFC 5321: email <= 254)
        const key = email.toLowerCase()
        // tentativo prenotato PRIMA di qualsiasi await: le raffiche concorrenti non aggirano il limite
        const r = reserve(clientIp(req), key)
        if (!r) return null
        const user = await prisma.user.findUnique({ where: { email } })
        const ok = !!user?.password && await bcrypt.compare(password, user.password)
        if (!ok) return null
        succeed(r)
        return user
      },
    }),

    // ── Account di test (solo development) ─────────────────────────────
    ...(DEV_LOGIN ? [
      CredentialsProvider({
        id:   'dev-test',
        name: 'Test Account (Dev)',
        credentials: {
          email: { label: 'Email test', type: 'email', placeholder: 'test@conservatorio.ch' },
        },
        async authorize({ email }) {
          const addr = email?.trim() || 'test@conservatorio.ch'
          // Crea/recupera utente di test nel DB
          const user = await prisma.user.upsert({
            where:  { email: addr },
            update: {},
            create: {
              email: addr,
              name:  'Test User',
              role:  addr === ADMIN_EMAIL ? 'ADMIN' : 'STUDENT',
            },
          })
          return user
        },
      }),
    ] : []),
  ],
  callbacks: {
    // Blocco istituzionale Google: solo domini autorizzati
    async signIn({ account, profile }) {
      if (account?.provider === 'google') {
        if (profile?.email_verified !== true) return '/accedi?error=DomainNotAllowed'
        const email = profile?.email ?? ''
        const allowed = ALLOWED_DOMAINS.some(d => email.endsWith(`@${d}`))
        if (!allowed) return '/accedi?error=DomainNotAllowed'
      }
      return true
    },
    async jwt({ token, user }) {
      if (user) { token.id = user.id; token.role = user.role; token.checkedAt = Date.now() }
      // Safety: se token.id non è un CUID DB (es. sub Google) → risolvi dal DB per email
      if (!token.id && token.email) {
        const dbUser = await prisma.user.findUnique({ where: { email: token.email }, select: { id: true, role: true } })
        if (dbUser) { token.id = dbUser.id; token.role = dbUser.role; token.checkedAt = Date.now() }
      }
      // Rilettura periodica da DB: ruolo revocato o utente cancellato => sessione non più valida
      if (token.id && Date.now() - (token.checkedAt ?? 0) > ROLE_REFRESH_MS) {
        const dbUser = await prisma.user.findUnique({ where: { id: token.id }, select: { role: true } })
        if (!dbUser) return null
        token.role = dbUser.role; token.checkedAt = Date.now()
      }
      return token
    },
    async session({ session, token }) {
      session.user.id      = token.id
      session.user.role    = token.role
      session.user.isAdmin = token.role === 'ADMIN'
      return session
    },
  },
  events: {
    // primo admin: la casella istituzionale, alla prima registrazione
    async createUser({ user }) {
      if (user.email === ADMIN_EMAIL) await prisma.user.update({ where: { id: user.id }, data: { role: 'ADMIN' } })
    },
  },
  pages: { signIn: '/accedi' },
}

export const { handlers, auth, signIn, signOut } = NextAuth(authOptions)

export async function requireAuth() {
  const session = await auth()
  if (!session?.user) return Response.json({ error: 'Non autenticato' }, { status: 401 })
  return session
}

export async function requireAdmin() {
  const session = await auth()
  if (!session?.user) return Response.json({ error: 'Non autenticato' }, { status: 401 })
  // Controlla isAdmin (da JWT) OPPURE email diretta OPPURE role DB
  if (!isAdminSession(session)) return Response.json({ error: 'Accesso negato' }, { status: 403 })
  return session
}
