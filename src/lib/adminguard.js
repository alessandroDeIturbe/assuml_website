import { auth, isAdminSession } from '@/lib/auth'
import { redirect } from 'next/navigation'

// Unico controllo admin delle pagine /admin. Lo chiama il layout e, per difesa, ogni pagina che legge dati:
// nelle navigazioni lato client Next.js non riesegue il layout, quindi il solo layout non protegge le query delle pagine.
export async function adminSession() {
  const session = await auth()
  if (!isAdminSession(session)) redirect('/')
  return session
}
