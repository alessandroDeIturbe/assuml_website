import { prisma } from '@/lib/prisma'
import { adminSession } from '@/lib/adminguard'
import ReceiptsQueue from '@/components/admin/ReceiptsQueue'

export const metadata = { title: 'Ricevute da verificare — Admin ASSUML' }
export const dynamic = 'force-dynamic'

export default async function AdminReceiptsPage() {
  await adminSession()
  const purchases = await prisma.purchase.findMany({
    where:   { purchaseStatus: 'PENDING_APPROVAL' },
    orderBy: { purchasedAt: 'asc' },
    select: {
      id: true, amountPaid: true, currency: true, receiptKey: true, purchasedAt: true, rejectReason: true, rejectedAt: true,
      user: { select: { name: true, email: true } },
      note: { select: { title: true, price: true, currency: true, author: { select: { name: true, email: true } } } },
    },
  })
  return <ReceiptsQueue initialPurchases={purchases} now={Date.now()} />
}
