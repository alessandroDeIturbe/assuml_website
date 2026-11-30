// Ordini dello shop (V5), lato server: creazione, annullamento con restituzione dei pezzi, webhook Stripe.
// Ogni funzione riceve prisma: i test passano un finto client. Prezzi e disponibilità vengono SOLO dal DB (priceCart).
import { priceCart, MAX_OPEN_ORDERS, OPEN_STATUSES, STRIPE_MIN_CENTS } from '@/lib/shop.mjs'

// errore previsto (stato HTTP + messaggio per l'utente): annulla la transazione e diventa la risposta della rotta
const shopError = (status, message) => Object.assign(new Error(message), { status, shop: true })
const lockTimeout = (e) => /55P03|lock timeout/i.test(`${e?.meta?.code ?? ''} ${e?.message ?? ''}`)

// { order } oppure { error: [stato, messaggio] }. Lock per utente: due cassa in parallelo non superano il tetto di ordini aperti.
export async function createOrder(prisma, { userId, cart, method }) {
  try {
    const order = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SET LOCAL lock_timeout = '3s'`
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'shop:' + userId}))`
      const open = await tx.shopOrder.count({ where: { userId, status: { in: OPEN_STATUSES } } })
      if (open >= MAX_OPEN_ORDERS) throw shopError(429, 'Hai già ordini da pagare: completali o scrivici prima di farne altri')
      const items = await tx.shopItem.findMany({ where: { id: { in: [...new Set(cart.map(l => l.itemId))] } } })
      const p = priceCart(cart, items)
      if (!p.ok) throw shopError(409, p.error)
      if (method === 'STRIPE' && p.totalCents < STRIPE_MIN_CENTS) throw shopError(422, 'Con la carta il minimo è CHF 0.50')
      // pezzi scalati solo se l'articolo ha un limite; la condizione gte impedisce di andare sotto zero con ordini concorrenti
      for (const n of p.need) {
        const it = items.find(i => i.id === n.itemId)
        if (it.stock == null) continue
        const r = await tx.shopItem.updateMany({ where: { id: n.itemId, stock: { gte: n.qty } }, data: { stock: { decrement: n.qty } } })
        if (r.count === 0) throw shopError(409, `Disponibilità di «${it.name}» cambiata: ricarica la pagina`)
      }
      return tx.shopOrder.create({
        data: { userId, method, totalCents: p.totalCents, lines: { create: p.lines } },
        select: { id: true, method: true, totalCents: true, lines: { select: { name: true, variant: true, qty: true, unitCents: true } } },
      })
    }, { timeout: 15_000, maxWait: 5_000 })
    return { order }
  } catch (e) {
    if (e?.shop) return { error: [e.status, e.message] }
    if (lockTimeout(e)) return { error: [429, 'Un altro ordine è in corso: riprova tra qualche secondo'] }
    throw e
  }
}

// Annulla se lo stato è tra `from` (e il metodo coincide, se indicato) e rimette i pezzi; false se lo stato era già cambiato
export async function cancelOrder(prisma, id, { from, method = null, reason }) {
  return prisma.$transaction(async (tx) => {
    const r = await tx.shopOrder.updateMany({ where: { id, status: { in: from }, ...(method ? { method } : {}) }, data: { status: 'CANCELLED', cancelReason: String(reason ?? '').slice(0, 300) } })
    if (r.count === 0) return false
    const lines = await tx.shopOrderLine.findMany({ where: { orderId: id }, select: { itemId: true, qty: true } })
    for (const l of lines) await tx.shopItem.updateMany({ where: { id: l.itemId, stock: { not: null } }, data: { stock: { increment: l.qty } } })
    return true
  })
}

// Eventi Stripe con metadata.shopOrderId (stesso endpoint delle donazioni). Idempotente: ogni cambio è un updateMany condizionato.
export async function shopWebhook(prisma, event) {
  const s = event?.data?.object ?? {}
  const id = s.metadata?.shopOrderId
  if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(id)) return 'ignored'
  if (event.type === 'checkout.session.completed' || event.type === 'checkout.session.async_payment_succeeded') {
    if (s.payment_status !== 'paid' || s.currency !== 'chf') return 'unpaid'
    const o = await prisma.shopOrder.findUnique({ where: { id }, select: { status: true, method: true, totalCents: true, stripeSessionId: true } })
    if (!o || o.method !== 'STRIPE' || s.amount_total !== o.totalCents || o.stripeSessionId !== s.id) {
      console.error('[shop/webhook] ordine o importo non corrispondente', s.id)
      return 'mismatch'
    }
    const r = await prisma.shopOrder.updateMany({ where: { id, status: 'PENDING_PAYMENT', method: 'STRIPE', stripeSessionId: s.id }, data: { status: 'PAID', paidAt: new Date() } })
    if (r.count) return 'paid'
    // pagato su un ordine già annullato (sessione scaduta o annullata dall'admin): serve un rimborso a mano
    if (o.status === 'CANCELLED') console.error('[shop-reconciliation] pagamento su ordine annullato: rimborsare dalla dashboard Stripe', JSON.stringify({ id, session: s.id }))
    return 'already'
  }
  if (event.type === 'checkout.session.expired' || event.type === 'checkout.session.async_payment_failed') {
    return (await cancelOrder(prisma, id, { from: ['PENDING_PAYMENT'], method: 'STRIPE', reason: 'Pagamento con carta non completato' })) ? 'cancelled' : 'already'
  }
  return 'ignored'
}
