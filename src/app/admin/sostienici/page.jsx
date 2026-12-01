import { prisma } from '@/lib/prisma'
import { adminSession } from '@/lib/adminguard'
import { DICTS } from '@/lib/dict'
import { versionStamp } from '@/lib/statuto.mjs'
import { SUPPORT_SLUG, normalizeSupport, supportDefaults } from '@/lib/sostienici.mjs'
import SostieniciPanel from '@/components/admin/SostieniciPanel'

export const metadata = { title: 'Sostienici — Admin ASSUML' }
export const dynamic = 'force-dynamic'

// Senza riga salvata l'editor parte dai testi attuali del sito (dizionari it/en)
export default async function AdminSostieniciPage() {
  await adminSession()
  const row = await prisma.project.findUnique({ where: { slug: SUPPORT_SLUG } })
  const initial = row ? normalizeSupport(row.content).value : supportDefaults(DICTS.it.sostienici, DICTS.en.sostienici)
  return <SostieniciPanel initial={initial} initialUpdatedAt={versionStamp(row)} />
}
