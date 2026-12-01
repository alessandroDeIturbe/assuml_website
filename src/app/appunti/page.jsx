import Link          from 'next/link'
import { getLang } from '@/lib/lang'
import { tFor } from '@/lib/dict'
import { prisma }    from '@/lib/prisma'
import { auth, isAdminSession } from '@/lib/auth'
import AppuntiClient from './AppuntiClient'

export const metadata = { title: 'Appunti & Dispense — ASSUML' }
export const dynamic  = 'force-dynamic'

async function getNotes() {
  try {
    return await prisma.note.findMany({
      where:   { status: 'APPROVED' },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true, title: true, price: true, currency: true, description: true,
        author: { select: { name: true } },  // paymentInfo/email mai nei props pubblici: vedi GET /api/notes/[id]/pay
      },
    })
  } catch (e) {
    console.error('[appunti] getNotes:', e?.message)
    return []
  }
}

async function getPurchasedIds(userId) {
  if (!userId) return []
  try {
    const rows = await prisma.purchase.findMany({ where: { userId, purchaseStatus: 'ACTIVE' }, select: { noteId: true } })
    return rows.map(r => r.noteId)
  } catch { return [] }
}

export default async function AppuntiPage() {
  const lang = await getLang()
  const t = tFor(lang)
  const [notes, session] = await Promise.all([getNotes(), auth()])
  const userId  = session?.user?.id ?? null
  const isAdmin = isAdminSession(session)
  const purchasedIds = await getPurchasedIds(userId)

  return (
    <div className="max-w-6xl mx-auto px-6">
      <section>
        <div className="flex items-end justify-between gap-8 flex-wrap">
          <h1>
            {t('appunti.title')}
          </h1>
          <Link
            href="/appunti/upload"
            className="shrink-0 px-5 py-2.5 bg-neutral-900 dark:bg-white text-white dark:text-neutral-900 text-sm font-semibold hover:opacity-75 transition"
          >
            {t('appunti.carica')}
          </Link>
        </div>
        <p className="mt-6 max-w-xl">
          {t('appunti.intro')}
        </p>
      </section>
      <section className="border-b border-neutral-200 dark:border-neutral-700">
        <AppuntiClient notes={notes} isAdmin={isAdmin} purchasedIds={purchasedIds} />
      </section>
    </div>
  )
}
