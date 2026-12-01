// POST — Stripe webhook: aggiorna Donation a COMPLETED o FAILED (fail-closed).
import { NextResponse }          from 'next/server'
import { prisma }                from '@/lib/prisma'
import { verifyWebhook, webhookError } from '@/lib/stripe'
import { shopWebhook } from '@/lib/shoporders'

export async function POST(req) {
  const rawBody = await req.text()
  let event
  try {
    event = verifyWebhook(rawBody, req.headers.get('stripe-signature'), process.env.STRIPE_WEBHOOK_SECRET)
  } catch (e) {
    return webhookError(e)
  }

  const session    = event.data.object
  // ordini dello shop (V5): stesso endpoint e stesso segreto delle donazioni; idempotente
  if (session?.metadata?.shopOrderId) {
    // fail-closed come il webhook delle note: se non riconcilia Stripe riprova e l'evento resta visibile in dashboard
    if ((await shopWebhook(prisma, event)) === 'mismatch') return NextResponse.json({ error: 'not reconciled' }, { status: 409 })
    return NextResponse.json({ received: true })
  }
  const donationId = session.metadata?.donationId
  if (!donationId) return NextResponse.json({ received: true })

  if (event.type === 'checkout.session.completed' || event.type === 'checkout.session.async_payment_succeeded') {
    if (session.payment_status === 'paid' && session.currency === 'chf') {
      const d = await prisma.donation.findUnique({ where: { id: donationId }, select: { amount: true } })
      if (d && session.amount_total === Math.round(d.amount * 100)) {
        try {
          await prisma.donation.updateMany({ where: { id: donationId, status: 'PENDING' }, data: { status: 'COMPLETED', stripeId: session.id } })
        } catch (e) {
          if (e.code !== 'P2002') throw e
        }
      } else console.error('[donate/webhook] importo non corrispondente', session.id)
    }
  } else if (event.type === 'checkout.session.expired' || event.type === 'checkout.session.async_payment_failed') {
    await prisma.donation.updateMany({ where: { id: donationId, status: 'PENDING' }, data: { status: 'FAILED' } })
  }
  return NextResponse.json({ received: true })
}
