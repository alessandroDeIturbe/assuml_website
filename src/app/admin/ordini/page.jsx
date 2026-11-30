import { prisma } from '@/lib/prisma'
import { adminSession } from '@/lib/adminguard'
import OrdersQueue from '@/components/admin/OrdersQueue'

export const metadata = { title: 'Ordini shop — Admin ASSUML' }
export const dynamic = 'force-dynamic'

// Ordini aperti (da pagare, ricevuta da verificare, da consegnare) e gli ultimi 30 chiusi
export default async function AdminOrdersPage() {
  await adminSession()
  const select = {
    id: true, status: true, method: true, totalCents: true, createdAt: true, receiptKey: true, note: true, cancelReason: true,
    user: { select: { name: true, email: true } },
    lines: { select: { name: true, variant: true, qty: true, unitCents: true } },
  }
  const [open, closed] = await Promise.all([
    prisma.shopOrder.findMany({ where: { status: { in: ['PENDING_PAYMENT', 'RECEIPT_SUBMITTED', 'PAID'] } }, orderBy: { createdAt: 'asc' }, select }),
    prisma.shopOrder.findMany({ where: { status: { in: ['PICKED_UP', 'CANCELLED'] } }, orderBy: { updatedAt: 'desc' }, take: 30, select }),
  ])
  const plain = (o) => ({ ...o, createdAt: o.createdAt.toISOString() })
  return <OrdersQueue initialOrders={[...open, ...closed].map(plain)} now={Date.now()} />
}
