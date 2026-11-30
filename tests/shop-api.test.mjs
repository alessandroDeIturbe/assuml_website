// Offline: rotte pubbliche dello shop (creazione ordine, ricevuta). Login, validazione, metodo ammesso, Stripe solo dal server, proprietà dell'ordine.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { readCapped } from '../src/lib/adminutil.mjs'
import { matchesMagic } from '../src/lib/filetype.js'
import { parseCart, normalizeShopSettings, methodsFor, SHOP_SLUG, RECEIPT_TYPES, MAX_RECEIPT_BYTES, ORDER_ID_RE, shopReceiptKey } from '../src/lib/shop.mjs'

const NextResponse = { json: (body, options = {}) => ({ body, status: options.status ?? 200 }) }
const SETTINGS = { iban: 'CH93 0076 2011 6238 5295 7', stripe: true, manual: true }
const user = { user: { id: 'u1', email: 'a@conservatorio.ch' } }

async function route(file, names, deps) {
  let code = await readFile(new URL(file, import.meta.url), 'utf8')
  code = code.replace(/^import .*$/gm, '').replace(/export async function /g, 'async function ')
  return new Function(...Object.keys(deps), `${code}\nreturn { ${names} }`)(...Object.values(deps))
}

async function orders({ session = user, settings = SETTINGS, stripeOk = true, sessionFails = false, created = { order: { id: 'o1', method: 'MANUAL', totalCents: 9000, lines: [{ name: 'Felpa', variant: 'M', qty: 2, unitCents: 4500 }] } } } = {}) {
  const calls = []
  const prisma = {
    project: { findUnique: async () => (settings ? { content: settings } : null) },
    shopOrder: { update: async (a) => { calls.push(['update', a]) } },
  }
  const stripe = { checkout: { sessions: { create: async (a) => { calls.push(['stripe', a]); if (sessionFails) throw new Error('down'); return { id: 'cs_1', url: 'https://checkout.stripe.com/x' } } } } }
  const deps = {
    NextResponse, prisma, readCapped, parseCart, normalizeShopSettings, methodsFor, SHOP_SLUG,
    auth: async () => session,
    getStripe: () => { if (!stripeOk) throw new Error('STRIPE_SECRET_KEY mancante'); return stripe },
    createOrder: async (p, a) => { calls.push(['create', a]); return typeof created === 'function' ? created(a) : { order: { ...created.order, method: a.method } } },
    cancelOrder: async (p, id, a) => { calls.push(['cancel', id, a]); return true },
  }
  return { ...(await route('../src/app/api/shop/orders/route.js', 'POST', deps)), calls }
}
const jreq = (obj) => ({ body: new Blob([typeof obj === 'string' ? obj : JSON.stringify(obj)]).stream() })
const cart = [{ itemId: 'i1', variant: 'M', qty: 2, priceCents: 1 }]

test('POST ordini: login, corpo, carrello e metodo validati prima di toccare gli ordini', async () => {
  const a = await orders({ session: null })
  assert.equal((await a.POST(jreq({ cart, method: 'MANUAL' }))).status, 401)
  const b = await orders()
  assert.equal((await b.POST(jreq('x'.repeat(20000)))).status, 413)
  assert.equal((await b.POST(jreq('{no'))).status, 400)
  assert.equal((await b.POST(jreq({ cart: [], method: 'MANUAL' }))).status, 422)
  assert.equal((await b.POST(jreq({ cart, method: 'CASH' }))).status, 422)
  const c = await orders({ settings: { stripe: false, manual: false } })
  assert.equal((await c.POST(jreq({ cart, method: 'MANUAL' }))).status, 422)
  const d = await orders({ stripeOk: false })
  assert.equal((await d.POST(jreq({ cart, method: 'STRIPE' }))).status, 503)
  assert.equal([...a.calls, ...b.calls, ...c.calls, ...d.calls].filter(x => x[0] === 'create').length, 0)
})

test('POST ordini MANUAL: carrello ripulito (nessun prezzo dal browser), risposta con la pagina dell\'ordine', async () => {
  const a = await orders()
  const r = await a.POST(jreq({ cart, method: 'MANUAL' }))
  assert.equal(r.status, 201)
  assert.deepEqual(r.body, { id: 'o1', next: '/shop/ordini/o1' })
  assert.deepEqual(a.calls[0], ['create', { userId: 'u1', cart: [{ itemId: 'i1', variant: 'M', qty: 2 }], method: 'MANUAL' }])
  const e = await orders({ created: () => ({ error: [409, 'non disponibile'] }) })
  assert.deepEqual((await e.POST(jreq({ cart, method: 'MANUAL' }))).body, { error: 'non disponibile' })
})

test('POST ordini STRIPE: righe e importi dall\'ordine del server, sessione salvata; se Stripe fallisce l\'ordine si annulla', async () => {
  const a = await orders()
  const r = await a.POST(jreq({ cart, method: 'STRIPE' }))
  assert.equal(r.status, 201)
  assert.equal(r.body.url, 'https://checkout.stripe.com/x')
  const s = a.calls.find(c => c[0] === 'stripe')[1]
  assert.deepEqual(s.line_items, [{ quantity: 2, price_data: { currency: 'chf', unit_amount: 4500, product_data: { name: 'Felpa (M)' } } }])
  assert.deepEqual(s.metadata, { shopOrderId: 'o1' })
  assert.ok(s.expires_at - Date.now() / 1000 >= 30 * 60)
  assert.deepEqual(a.calls.find(c => c[0] === 'update')[1], { where: { id: 'o1' }, data: { stripeSessionId: 'cs_1' } })
  const b = await orders({ sessionFails: true })
  assert.equal((await b.POST(jreq({ cart, method: 'STRIPE' }))).status, 502)
  assert.equal(b.calls.at(-1)[0], 'cancel')
  assert.deepEqual(b.calls.at(-1)[2].from, ['PENDING_PAYMENT'])
})

// ── ricevuta ─────────────────────────────────────────────────────────────
const PDF = Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(100, 32), Buffer.from('\n%%EOF')])
function freq(file) { const fd = new FormData(); if (file) fd.set('receipt', file); return { formData: async () => fd } }
async function receipt({ session = user, order = { status: 'PENDING_PAYMENT', method: 'MANUAL' }, updated = 1, putFails = false } = {}) {
  const calls = []
  const tx = {
    $executeRaw: async (s, v) => { calls.push(['sql', v]) },
    shopOrder: {
      findFirst: async ({ where }) => { calls.push(['find', where]); return order },
      updateMany: async (a) => { calls.push(['update', a]); return { count: updated } },
    },
  }
  const deps = {
    NextResponse, auth: async () => session, prisma: { $transaction: async (fn) => fn(tx) },
    PutObjectCommand: class { constructor(i) { this.input = i } },
    getS3: () => ({ send: async (cmd) => { calls.push(['put', cmd.input]); if (putFails) throw new Error('down') } }),
    BUCKET: () => 'b', matchesMagic, nanoid: () => 'rnd', RECEIPT_TYPES, MAX_RECEIPT_BYTES, ORDER_ID_RE, shopReceiptKey,
  }
  return { ...(await route('../src/app/api/shop/orders/[id]/receipt/route.js', 'POST', deps)), calls }
}
const params = (id) => ({ params: Promise.resolve({ id }) })

test('ricevuta: login, id, file obbligatorio, tipo e contenuto controllati prima del DB', async () => {
  const a = await receipt({ session: null })
  assert.equal((await a.POST(freq(new File([PDF], 'r.pdf', { type: 'application/pdf' })), params('o1'))).status, 401)
  const b = await receipt()
  assert.equal((await b.POST(freq(null), params('../x'))).status, 404)
  assert.equal((await b.POST(freq(null), params('o1'))).status, 422)
  assert.equal((await b.POST(freq(new File(['x'], 'r.txt', { type: 'text/plain' })), params('o1'))).status, 422)
  assert.equal((await b.POST(freq(new File(['non pdf'], 'r.pdf', { type: 'application/pdf' })), params('o1'))).status, 415)
  assert.equal(b.calls.length, 0)
})

test('ricevuta: solo l\'autore, solo ordini MANUAL da pagare; chiave decisa dal server, PUT condizionale', async () => {
  const pdf = () => new File([PDF], 'r.pdf', { type: 'application/pdf' })
  const a = await receipt()
  const r = await a.POST(freq(pdf()), params('o1'))
  assert.equal(r.status, 201)
  assert.deepEqual(a.calls.find(c => c[0] === 'find')[1], { id: 'o1', userId: 'u1' })
  const put = a.calls.find(c => c[0] === 'put')[1]
  assert.equal(put.Key, 'shop-receipts/u1/o1_rnd.pdf')
  assert.equal(put.IfNoneMatch, '*')
  assert.deepEqual(a.calls.find(c => c[0] === 'update')[1].data, { status: 'RECEIPT_SUBMITTED', receiptKey: 'shop-receipts/u1/o1_rnd.pdf', note: null })
  assert.equal((await (await receipt({ order: null })).POST(freq(pdf()), params('o1'))).status, 404)
  assert.equal((await (await receipt({ order: { status: 'PENDING_PAYMENT', method: 'STRIPE' } })).POST(freq(pdf()), params('o1'))).status, 409)
  assert.equal((await (await receipt({ order: { status: 'PAID', method: 'MANUAL' } })).POST(freq(pdf()), params('o1'))).status, 409)
  assert.equal((await (await receipt({ putFails: true })).POST(freq(pdf()), params('o1'))).status, 502)
  assert.equal((await (await receipt({ updated: 0 })).POST(freq(pdf()), params('o1'))).status, 409)
})
