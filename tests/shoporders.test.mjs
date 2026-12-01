// Offline: creazione ordini (prezzi dal DB, tetto di ordini aperti, pezzi), annullamento con restituzione, webhook idempotente
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { priceCart, MAX_OPEN_ORDERS, OPEN_STATUSES, STRIPE_MIN_CENTS } from '../src/lib/shop.mjs'

async function lib() {
  let code = await readFile(new URL('../src/lib/shoporders.js', import.meta.url), 'utf8')
  code = code.replace(/^import .*$/gm, '').replace(/export async function /g, 'async function ')
  const deps = { priceCart, MAX_OPEN_ORDERS, OPEN_STATUSES, STRIPE_MIN_CENTS }
  return new Function(...Object.keys(deps), `${code}\nreturn { createOrder, cancelOrder, shopWebhook }`)(...Object.values(deps))
}

// finto DB in memoria: articoli, ordini, righe; registra le chiamate
function fakeDb({ items = [], orders = [], open = 0, lockFails = false } = {}) {
  const calls = []
  const db = { items: items.map(i => ({ ...i })), orders: orders.map(o => ({ ...o })), lines: [] }
  const tx = {
    $executeRaw: async (strings, v) => { calls.push(['sql', strings.join('?'), v]); if (lockFails && String(strings.join('')).includes('advisory')) throw Object.assign(new Error('lock timeout'), { meta: { code: '55P03' } }) },
    shopOrder: {
      count: async () => open,
      create: async ({ data }) => { const o = { id: 'o1', status: 'PENDING_PAYMENT', ...data, lines: data.lines.create }; db.orders.push(o); calls.push(['create', data]); return { id: o.id, method: o.method, totalCents: o.totalCents, lines: o.lines } },
      updateMany: async ({ where, data }) => {
        const hit = db.orders.filter(o => o.id === where.id && (!where.status || (where.status.in ? where.status.in.includes(o.status) : o.status === where.status)) && (!where.method || o.method === where.method) && (!where.stripeSessionId || o.stripeSessionId === where.stripeSessionId))
        hit.forEach(o => Object.assign(o, data))
        calls.push(['orderUpdate', where, data, hit.length])
        return { count: hit.length }
      },
      findUnique: async ({ where }) => db.orders.find(o => o.id === where.id) ?? null,
    },
    shopOrderLine: { findMany: async ({ where }) => (db.orders.find(o => o.id === where.orderId)?.lines ?? []) },
    shopItem: {
      findMany: async ({ where }) => db.items.filter(i => where.id.in.includes(i.id)),
      updateMany: async ({ where, data }) => {
        const it = db.items.find(i => i.id === where.id)
        let ok = !!it
        if (ok && where.stock?.gte != null) ok = it.stock != null && it.stock >= where.stock.gte
        if (ok && where.stock && 'not' in where.stock) ok = it.stock !== null
        if (ok && data.stock?.decrement) it.stock -= data.stock.decrement
        if (ok && data.stock?.increment) it.stock += data.stock.increment
        calls.push(['stock', where.id, data.stock, ok])
        return { count: ok ? 1 : 0 }
      },
    },
  }
  // rollback semplificato: in caso di errore ripristina articoli e ordini
  const prisma = { ...tx, $transaction: async (fn) => { const snap = JSON.stringify([db.items, db.orders]); try { return await fn(tx) } catch (e) { [db.items, db.orders] = JSON.parse(snap); throw e } } }
  return { prisma, db, calls }
}
const item = (o = {}) => ({ id: 'i1', name: 'Felpa', priceCents: 4500, active: true, published: true, soldOut: false, stock: null, variants: [], ...o })
const cart = [{ itemId: 'i1', variant: '', qty: 2 }]

test('createOrder: lock per utente, prezzi del DB, righe con nome e prezzo', async () => {
  const { createOrder } = await lib()
  const f = fakeDb({ items: [item()] })
  const r = await createOrder(f.prisma, { userId: 'u1', cart, method: 'MANUAL' })
  assert.equal(r.order.totalCents, 9000)
  assert.ok(f.calls.some(c => c[0] === 'sql' && c[2] === 'shop:u1'))
  const created = f.calls.find(c => c[0] === 'create')[1]
  assert.deepEqual(created.lines.create, [{ itemId: 'i1', name: 'Felpa', variant: null, qty: 2, unitCents: 4500 }])
  assert.equal(created.userId, 'u1')
})

test('createOrder: tetto di ordini aperti, articolo non disponibile, minimo carta, lock occupato', async () => {
  const { createOrder } = await lib()
  assert.equal((await createOrder(fakeDb({ items: [item()], open: MAX_OPEN_ORDERS }).prisma, { userId: 'u1', cart, method: 'MANUAL' })).error[0], 429)
  assert.equal((await createOrder(fakeDb({ items: [item({ soldOut: true })] }).prisma, { userId: 'u1', cart, method: 'MANUAL' })).error[0], 409)
  assert.equal((await createOrder(fakeDb({ items: [item({ priceCents: 10 })] }).prisma, { userId: 'u1', cart: [{ itemId: 'i1', variant: '', qty: 1 }], method: 'STRIPE' })).error[0], 422)
  assert.equal((await createOrder(fakeDb({ items: [item()], lockFails: true }).prisma, { userId: 'u1', cart, method: 'MANUAL' })).error[0], 429)
})

test('createOrder: pezzi scalati in modo condizionato; se cambiano nel frattempo, niente ordine', async () => {
  const { createOrder } = await lib()
  const f = fakeDb({ items: [item({ stock: 5 })] })
  assert.ok((await createOrder(f.prisma, { userId: 'u1', cart, method: 'MANUAL' })).order)
  assert.equal(f.db.items[0].stock, 3)
  // priceCart vede 3 pezzi ma intanto un altro ordine li ha presi: updateMany con gte fallisce -> 409 e rollback
  const g = fakeDb({ items: [item({ stock: 2 })] })
  const orig = g.prisma.$transaction
  g.prisma.$transaction = async (fn) => orig(async (tx) => fn({ ...tx, shopItem: { ...tx.shopItem, findMany: async () => [item({ stock: 3 })] } }))
  const r = await createOrder(g.prisma, { userId: 'u1', cart: [{ itemId: 'i1', variant: '', qty: 3 }], method: 'MANUAL' })
  assert.equal(r.error[0], 409)
  assert.equal(g.db.orders.length, 0)
  assert.equal(g.db.items[0].stock, 2)
})

test('cancelOrder: solo dagli stati ammessi, pezzi restituiti una volta sola', async () => {
  const { cancelOrder } = await lib()
  const f = fakeDb({ items: [item({ stock: 1 }), item({ id: 'i2', stock: null })], orders: [{ id: 'o1', status: 'PENDING_PAYMENT', method: 'MANUAL', lines: [{ itemId: 'i1', qty: 2 }, { itemId: 'i2', qty: 1 }] }] })
  assert.equal(await cancelOrder(f.prisma, 'o1', { from: ['PENDING_PAYMENT', 'RECEIPT_SUBMITTED'], reason: 'prova' }), true)
  assert.equal(f.db.items[0].stock, 3)
  assert.equal(f.db.items[1].stock, null)
  assert.equal(f.db.orders[0].cancelReason, 'prova')
  assert.equal(await cancelOrder(f.prisma, 'o1', { from: ['PENDING_PAYMENT'], reason: 'di nuovo' }), false)
  assert.equal(f.db.items[0].stock, 3)
  const paid = fakeDb({ orders: [{ id: 'o2', status: 'PAID', method: 'STRIPE', lines: [] }] })
  assert.equal(await cancelOrder(paid.prisma, 'o2', { from: ['PENDING_PAYMENT', 'RECEIPT_SUBMITTED'], reason: 'x' }), false)
  assert.equal(paid.db.orders[0].status, 'PAID')
})

test('shopWebhook: pagato una volta sola, importo e sessione controllati, scadenza annulla', async () => {
  const { shopWebhook } = await lib()
  const ev = (type, o = {}) => ({ type, data: { object: { id: 'cs_1', payment_status: 'paid', currency: 'chf', amount_total: 9000, metadata: { shopOrderId: 'o1' }, ...o } } })
  const order = () => ({ id: 'o1', status: 'PENDING_PAYMENT', method: 'STRIPE', totalCents: 9000, stripeSessionId: 'cs_1', lines: [] })
  const f = fakeDb({ orders: [order()] })
  assert.equal(await shopWebhook(f.prisma, ev('checkout.session.completed')), 'paid')
  assert.equal(f.db.orders[0].status, 'PAID')
  assert.equal(await shopWebhook(f.prisma, ev('checkout.session.completed')), 'already')
  assert.equal(await shopWebhook(f.prisma, ev('checkout.session.expired')), 'already')
  assert.equal(f.db.orders[0].status, 'PAID')
  assert.equal(await shopWebhook(fakeDb({ orders: [order()] }).prisma, ev('checkout.session.completed', { amount_total: 1 })), 'mismatch')
  assert.equal(await shopWebhook(fakeDb({ orders: [order()] }).prisma, ev('checkout.session.completed', { id: 'cs_altro' })), 'mismatch')
  assert.equal(await shopWebhook(fakeDb({ orders: [order()] }).prisma, ev('checkout.session.completed', { payment_status: 'unpaid' })), 'unpaid')
  assert.equal(await shopWebhook(fakeDb({ orders: [{ ...order(), method: 'MANUAL' }] }).prisma, ev('checkout.session.completed')), 'mismatch')
  const g = fakeDb({ orders: [order()] })
  assert.equal(await shopWebhook(g.prisma, ev('checkout.session.expired')), 'cancelled')
  assert.equal(g.db.orders[0].status, 'CANCELLED')
  assert.equal(await shopWebhook(g.prisma, ev('checkout.session.completed')), 'already')
  assert.equal(await shopWebhook(g.prisma, ev('checkout.session.completed', { metadata: {} })), 'ignored')
  assert.equal(await shopWebhook(g.prisma, ev('checkout.session.completed', { metadata: { shopOrderId: '../x' } })), 'ignored')
})
