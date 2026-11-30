// PATCH /api/admin/shop/orders/[id] — azioni admin sugli ordini: { action, expectedReceiptKey?, reason? }. Solo admin.
// confirm: ricevuta vista -> PAID (con la stessa receiptKey esaminata); reject: ricevuta non valida -> di nuovo da pagare, con motivo;
// pickup: PAID -> PICKED_UP; cancel: ordini non pagati -> CANCELLED con motivo, pezzi restituiti. Un ordine pagato non torna indietro.
import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireAdmin } from '@/lib/auth'
import { readCapped } from '@/lib/adminutil.mjs'
import { canDo, TRANSITIONS, ORDER_ID_RE, RECEIPT_PREFIX } from '@/lib/shop.mjs'
import { cancelOrder } from '@/lib/shoporders'

const fail = (status, error) => NextResponse.json({ error }, { status })
const CHANGED = "L'ordine è cambiato nel frattempo: ricarica la pagina"

export async function PATCH(req, { params }) {
  const session = await requireAdmin()
  if (session instanceof Response) return session
  const { id } = await params
  if (typeof id !== 'string' || !ORDER_ID_RE.test(id)) return fail(404, 'Ordine non trovato')
  const bytes = await readCapped(req.body, 4096)
  if (!bytes) return fail(413, 'Richiesta troppo grande')
  let body
  try { body = JSON.parse(new TextDecoder().decode(bytes)) } catch { return fail(400, 'Body non valido') }
  const action = typeof body?.action === 'string' ? body.action : ''
  if (!['confirm', 'reject', 'pickup', 'cancel'].includes(action)) return fail(422, 'Azione non valida')
  const reason = typeof body?.reason === 'string' ? body.reason.trim() : ''
  if ((action === 'reject' || action === 'cancel') && (reason.length < 3 || reason.length > 300)) return fail(422, 'Scrivi il motivo (da 3 a 300 caratteri): lo vede chi ha ordinato')
  const key = typeof body?.expectedReceiptKey === 'string' ? body.expectedReceiptKey : ''
  if ((action === 'confirm' || action === 'reject') && (!key.startsWith(`${RECEIPT_PREFIX}/`) || key.length > 512)) return fail(400, 'Ricevuta esaminata obbligatoria')

  const order = await prisma.shopOrder.findUnique({ where: { id }, select: { status: true, method: true, receiptKey: true } })
  if (!order) return fail(404, 'Ordine non trovato')
  if (!canDo(action, order)) return fail(409, CHANGED)

  let ok
  if (action === 'cancel') ok = await cancelOrder(prisma, id, { from: TRANSITIONS.cancel.from, reason })
  else {
    const where = action === 'pickup' ? { id, status: 'PAID' } : { id, status: 'RECEIPT_SUBMITTED', method: 'MANUAL', receiptKey: key }
    const data = action === 'confirm' ? { status: 'PAID', paidAt: new Date() }
      : action === 'reject' ? { status: 'PENDING_PAYMENT', note: reason }
      : { status: 'PICKED_UP', pickedUpAt: new Date() }
    ok = (await prisma.shopOrder.updateMany({ where, data })).count === 1
  }
  if (!ok) return fail(409, CHANGED)
  return NextResponse.json({ ok: true, status: TRANSITIONS[action].to })
}
