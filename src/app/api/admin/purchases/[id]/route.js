// PATCH /api/admin/purchases/[id] — esito della verifica di una ricevuta P2P. Body { action?, expectedReceiptKey, reason? }. Solo admin.
// approve (predefinita): PENDING_APPROVAL -> ACTIVE. reject: PENDING_APPROVAL -> PENDING_RECEIPT con motivo; il compratore lo vede
// nell'area personale e carica un'altra ricevuta. Un acquisto ACTIVE non retrocede mai (logica in src/lib/purchases.mjs).
import { NextResponse } from 'next/server'
import { prisma }       from '@/lib/prisma'
import { requireAdmin } from '@/lib/auth'
import { parseReview, reviewUpdate } from '@/lib/purchases.mjs'

export async function PATCH(req, { params }) {
  const session = await requireAdmin()
  if (session instanceof Response) return session

  // params è una Promise in Next.js 15+
  const { id } = await params

  const r = parseReview(await req.json().catch(() => null))
  if (r.error) return NextResponse.json({ error: r.error }, { status: r.status })
  const { where, data } = reviewUpdate(id, r, new Date())
  const n = await prisma.purchase.updateMany({ where, data })
  if (n.count === 0) return NextResponse.json({ error: 'Acquisto o ricevuta cambiati; ricarica la pagina' }, { status: 409 })
  const purchase = await prisma.purchase.findUnique({
    where: { id },
    select: { id: true, purchaseStatus: true, userId: true, noteId: true },
  })
  return NextResponse.json(purchase)
}
