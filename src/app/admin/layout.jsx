import { prisma } from '@/lib/prisma'
import { adminSession } from '@/lib/adminguard'
import AdminNav from '@/components/admin/AdminNav'

export const metadata = { title: 'Admin — ASSUML' }
export const dynamic = 'force-dynamic'

// Contenitore di tutte le pagine /admin: controllo admin, barra laterale con i contatori delle code.
// data-admin attiva le regole di globals.css che tolgono footer e titoli maiuscoli del sito.
export default async function AdminLayout({ children }) {
  const session = await adminSession()
  const [notes, receipts, orders] = await Promise.all([
    prisma.note.count({ where: { status: 'PENDING_APPROVAL' } }),
    prisma.purchase.count({ where: { purchaseStatus: 'PENDING_APPROVAL' } }),
    // ordini shop su cui agire: ricevute da verificare e pagati da consegnare (0 se la migrazione V5 manca)
    prisma.shopOrder.count({ where: { status: { in: ['RECEIPT_SUBMITTED', 'PAID'] } } }).catch(() => 0),
  ])
  return (
    <div data-admin className="lg:grid lg:grid-cols-[232px_minmax(0,1fr)] min-h-[calc(100vh-3.5rem)] border-t-2 border-neutral-900 dark:border-white font-sans text-[15px] leading-normal tabular-nums">
      <AdminNav counts={{ notes, receipts, orders }} email={session.user.email} />
      <div className="min-w-0">{children}</div>
    </div>
  )
}
