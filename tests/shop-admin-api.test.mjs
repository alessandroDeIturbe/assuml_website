// Offline: azioni admin sugli ordini (ruolo, motivo obbligatorio, ricevuta esaminata, transizioni, pagato che non torna indietro)
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { readCapped } from '../src/lib/adminutil.mjs'
import { canDo, TRANSITIONS, ORDER_ID_RE, RECEIPT_PREFIX } from '../src/lib/shop.mjs'

const NextResponse = { json: (body, options = {}) => ({ body, status: options.status ?? 200 }) }
const KEY = 'shop-receipts/u1/o1_rnd.pdf'

async function load({ admin = true, order = { status: 'RECEIPT_SUBMITTED', method: 'MANUAL', receiptKey: KEY }, count = 1 } = {}) {
  const calls = []
  const prisma = { shopOrder: {
    findUnique: async () => order,
    updateMany: async (a) => { calls.push(['update', a]); return { count } },
  } }
  let code = await readFile(new URL('../src/app/api/admin/shop/orders/[id]/route.js', import.meta.url), 'utf8')
  code = code.replace(/^import .*$/gm, '').replace(/export async function /g, 'async function ')
  const deps = { NextResponse, prisma, readCapped, canDo, TRANSITIONS, ORDER_ID_RE, RECEIPT_PREFIX,
    requireAdmin: async () => (admin ? { user: {} } : new Response(null, { status: 403 })),
    cancelOrder: async (p, id, a) => { calls.push(['cancel', id, a]); return count === 1 } }
  const { PATCH } = new Function(...Object.keys(deps), `${code}\nreturn { PATCH }`)(...Object.values(deps))
  return { PATCH, calls }
}
const jreq = (obj) => ({ body: new Blob([JSON.stringify(obj)]).stream() })
const params = (id = 'o1') => ({ params: Promise.resolve({ id }) })

test('ruolo, id, azione, motivo e ricevuta controllati prima di scrivere', async () => {
  assert.equal((await (await load({ admin: false })).PATCH(jreq({ action: 'confirm', expectedReceiptKey: KEY }), params())).status, 403)
  const a = await load()
  assert.equal((await a.PATCH(jreq({ action: 'confirm' }), params('../x'))).status, 404)
  assert.equal((await a.PATCH(jreq({ action: 'delete' }), params())).status, 422)
  assert.equal((await a.PATCH(jreq({ action: 'reject', expectedReceiptKey: KEY }), params())).status, 422)
  assert.equal((await a.PATCH(jreq({ action: 'cancel', reason: 'no' }), params())).status, 422)
  assert.equal((await a.PATCH(jreq({ action: 'confirm' }), params())).status, 400)
  assert.equal((await a.PATCH(jreq({ action: 'confirm', expectedReceiptKey: 'payment-receipts/x.pdf' }), params())).status, 400)
  assert.equal(a.calls.length, 0)
})

test('confirm: solo con la stessa ricevuta esaminata; reject torna da pagare col motivo', async () => {
  const a = await load()
  const r = await a.PATCH(jreq({ action: 'confirm', expectedReceiptKey: KEY }), params())
  assert.deepEqual(r.body, { ok: true, status: 'PAID' })
  const w = a.calls[0][1]
  assert.deepEqual(w.where, { id: 'o1', status: 'RECEIPT_SUBMITTED', method: 'MANUAL', receiptKey: KEY })
  assert.equal(w.data.status, 'PAID')
  assert.equal((await (await load({ count: 0 })).PATCH(jreq({ action: 'confirm', expectedReceiptKey: KEY }), params())).status, 409)
  const b = await load()
  assert.equal((await b.PATCH(jreq({ action: 'reject', expectedReceiptKey: KEY, reason: 'Importo diverso' }), params())).body.status, 'PENDING_PAYMENT')
  assert.deepEqual(b.calls[0][1].data, { status: 'PENDING_PAYMENT', note: 'Importo diverso' })
})

test('pagato: solo consegna; annullo e rifiuto vietati. Annullo dei non pagati restituisce i pezzi', async () => {
  const paid = { status: 'PAID', method: 'STRIPE', receiptKey: null }
  for (const body of [{ action: 'cancel', reason: 'per errore' }, { action: 'confirm', expectedReceiptKey: KEY }, { action: 'reject', expectedReceiptKey: KEY, reason: 'xxx' }]) {
    const a = await load({ order: paid })
    assert.equal((await a.PATCH(jreq(body), params())).status, 409, body.action)
    assert.equal(a.calls.length, 0)
  }
  const p = await load({ order: paid })
  assert.equal((await p.PATCH(jreq({ action: 'pickup' }), params())).body.status, 'PICKED_UP')
  assert.deepEqual(p.calls[0][1].where, { id: 'o1', status: 'PAID' })
  const c = await load({ order: { status: 'PENDING_PAYMENT', method: 'MANUAL', receiptKey: null } })
  assert.equal((await c.PATCH(jreq({ action: 'cancel', reason: 'Nessun pagamento' }), params())).body.status, 'CANCELLED')
  assert.deepEqual(c.calls[0], ['cancel', 'o1', { from: ['PENDING_PAYMENT', 'RECEIPT_SUBMITTED'], reason: 'Nessun pagamento' }])
  assert.equal((await (await load({ order: null })).PATCH(jreq({ action: 'pickup' }), params())).status, 404)
})
