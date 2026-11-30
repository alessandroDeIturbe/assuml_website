// POST /api/shop/orders — crea un ordine dal carrello (login richiesto). Corpo: { cart: [{ itemId, variant, qty }], method: 'STRIPE' | 'MANUAL' }.
// Prezzi, varianti e disponibilità li ricalcola il server dal DB (createOrder). STRIPE: risponde con l'URL di Stripe Checkout (chiavi live rifiutate da getStripe).
import { NextResponse } from 'next/server'
import { auth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { getStripe } from '@/lib/stripe'
import { readCapped } from '@/lib/adminutil.mjs'
import { parseCart, normalizeShopSettings, methodsFor, SHOP_SLUG } from '@/lib/shop.mjs'
import { createOrder, cancelOrder } from '@/lib/shoporders'

const BASE_URL = process.env.NEXT_PUBLIC_BASE_URL ?? 'http://localhost:3000'
const fail = (status, error) => NextResponse.json({ error }, { status })

export async function POST(req) {
  const session = await auth()
  const userId = session?.user?.id
  if (!userId) return fail(401, 'Accedi per ordinare')
  const bytes = await readCapped(req.body, 16 * 1024)
  if (!bytes) return fail(413, 'Richiesta troppo grande')
  let body
  try { body = JSON.parse(new TextDecoder().decode(bytes)) } catch { return fail(400, 'Body non valido') }
  const c = parseCart(body?.cart)
  if (!c.ok) return fail(422, c.error)
  const row = await prisma.project.findUnique({ where: { slug: SHOP_SLUG }, select: { content: true } })
  const method = body?.method
  if (!methodsFor(normalizeShopSettings(row?.content).value).includes(method)) return fail(422, 'Metodo di pagamento non disponibile')
  let stripe = null
  if (method === 'STRIPE') {
    try { stripe = getStripe() } catch { return fail(503, 'Pagamento con carta non disponibile: scegli TWINT o bonifico') }
  }

  const r = await createOrder(prisma, { userId, cart: c.cart, method })
  if (r.error) return fail(r.error[0], r.error[1])
  const order = r.order
  if (method === 'MANUAL') return NextResponse.json({ id: order.id, next: `/shop/ordini/${order.id}` }, { status: 201 })

  try {
    const s = await stripe.checkout.sessions.create({
      mode: 'payment',
      payment_method_types: ['card'],
      line_items: order.lines.map(l => ({ quantity: l.qty, price_data: { currency: 'chf', unit_amount: l.unitCents, product_data: { name: l.variant ? `${l.name} (${l.variant})` : l.name } } })),
      customer_email: session.user.email || undefined,
      client_reference_id: order.id,
      metadata: { shopOrderId: order.id },
      // scadenza minima ammessa da Stripe (30 min) + margine: poi il webhook annulla l'ordine e rimette i pezzi
      expires_at: Math.floor(Date.now() / 1000) + 31 * 60,
      success_url: `${BASE_URL}/shop/ordini/${order.id}?pagato=1`,
      cancel_url: `${BASE_URL}/shop/ordini/${order.id}`,
    })
    await prisma.shopOrder.update({ where: { id: order.id }, data: { stripeSessionId: s.id } })
    return NextResponse.json({ id: order.id, url: s.url }, { status: 201 })
  } catch (e) {
    console.error('[shop/checkout]', e?.message)
    await cancelOrder(prisma, order.id, { from: ['PENDING_PAYMENT'], method: 'STRIPE', reason: 'Pagamento con carta non avviato' }).catch(() => {})
    return fail(502, 'Pagamento con carta non disponibile: riprova o scegli TWINT o bonifico')
  }
}
