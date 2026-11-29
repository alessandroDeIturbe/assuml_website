// POST — Stripe webhook per confermare acquisti note (fail-closed: firma, stato, importo, valuta)
import { NextResponse }          from 'next/server'
import { prisma }                from '@/lib/prisma'
import { verifyWebhook, webhookError } from '@/lib/stripe'

const OK = ['checkout.session.completed', 'checkout.session.async_payment_succeeded']

export async function POST(req) {
  const raw = await req.text()
  let event
  try {
    event = verifyWebhook(raw, req.headers.get('stripe-signature'), process.env.STRIPE_NOTE_WEBHOOK_SECRET)
  } catch (e) {
    return webhookError(e)
  }

  if (!OK.includes(event.type)) return NextResponse.json({ received: true })

  const s      = event.data.object
  const noteId = s.metadata?.noteId
  const userId = s.metadata?.userId
  if (s.mode !== 'payment' || s.payment_status !== 'paid' || !noteId || !userId) {
    return NextResponse.json({ received: true, ignored: 'not_paid' })
  }

  const note = await prisma.note.findUnique({ where: { id: noteId }, select: { price: true, currency: true, status: true } })
  const user = note && await prisma.user.findUnique({ where: { id: userId }, select: { id: true } })
  const valid = note && user && note.status === 'APPROVED' &&
    s.currency?.toLowerCase() === note.currency.toLowerCase() &&
    s.amount_total === Math.round(note.price * 100)
  if (!valid) {
    // Pagamento incassato ma non riconciliabile (nota ritirata/prezzo cambiato): NON confermare con 2xx.
    // Non è riconciliazione durevole: Stripe ritenta per un tempo limitato; il pagamento resta visibile in Stripe (sessione s.id)
    // e va riconciliato/rimborsato a mano. Per questo il checkout note è spento di default (purchase/route.js).
    console.error('[notes/webhook] RICONCILIAZIONE MANUALE: pagamento non corrispondente, nessun accesso concesso', s.id)
    return NextResponse.json({ error: 'mismatch' }, { status: 409 })
  }

  try {
    await prisma.purchase.upsert({
      where:  { userId_noteId: { userId, noteId } },
      update: { purchaseStatus: 'ACTIVE', stripeId: s.id },
      create: { userId, noteId, stripeId: s.id, amountPaid: note.price, currency: note.currency, purchaseStatus: 'ACTIVE' },
    })
  } catch (e) {
    if (e.code !== 'P2002') throw e
    // Riga già presente (consegna duplicata, oppure acquisto P2P in corsa): il pagamento Stripe è valido, quindi ACTIVE. Mai perderlo con un 200.
    await prisma.purchase.updateMany({ where: { userId, noteId }, data: { purchaseStatus: 'ACTIVE', stripeId: s.id } })
  }
  return NextResponse.json({ received: true })
}
