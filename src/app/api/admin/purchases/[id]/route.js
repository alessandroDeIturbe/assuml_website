// PATCH /api/admin/purchases/[id] — sblocca un acquisto P2P (PENDING_APPROVAL → ACTIVE)
import { NextResponse } from 'next/server'
import { prisma }       from '@/lib/prisma'
import { requireAdmin } from '@/lib/auth'

export async function PATCH(req, { params }) {
  const session = await requireAdmin()
  if (session instanceof Response) return session

  // BUG-10 FIX: params è una Promise in Next.js 15 — deve essere awaited
  const { id } = await params

  const body = await req.json().catch(() => null)
  const expectedReceiptKey = body?.expectedReceiptKey
  if (typeof expectedReceiptKey !== 'string' || !expectedReceiptKey.startsWith('payment-receipts/') || expectedReceiptKey.length > 512) return NextResponse.json({ error: 'Ricevuta esaminata obbligatoria' }, { status: 400 })
  const r = await prisma.purchase.updateMany({ where: { id, purchaseStatus: 'PENDING_APPROVAL', receiptKey: expectedReceiptKey }, data: { purchaseStatus: 'ACTIVE' } })
  if (r.count === 0) return NextResponse.json({ error: 'Acquisto o ricevuta cambiati; ricarica la pagina' }, { status: 409 })
  const purchase = await prisma.purchase.findUnique({
    where: { id },
    select: { id: true, purchaseStatus: true, userId: true, noteId: true },
  })
  return NextResponse.json(purchase)
}
