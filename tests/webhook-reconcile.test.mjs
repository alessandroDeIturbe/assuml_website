// Offline: un pagamento Stripe valido ma non riconciliabile non deve essere confermato con 2xx (Stripe ritenterebbe mai).
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

async function route(path, names, deps) {
  let code = await readFile(new URL(path, import.meta.url), 'utf8')
  code = code.replace(/^import .*$/gm, '').replace(/export async function /g, 'async function ')
  return new Function(...Object.keys(deps), `${code}\nreturn {${names.join(',')}}`)(...Object.values(deps))
}
const NextResponse = { json: (body, options = {}) => ({ body, status: options.status ?? 200 }) }
const session = { id: 'cs_1', mode: 'payment', payment_status: 'paid', currency: 'chf', amount_total: 500, metadata: { noteId: 'n', userId: 'u' } }
const load = (note, upserts) => route('../src/app/api/notes/webhook/route.js', ['POST'], {
  NextResponse,
  prisma: {
    note: { findUnique: async () => note },
    user: { findUnique: async () => ({ id: 'u' }) },
    purchase: { upsert: async (a) => { upserts.push(a) } },
  },
  verifyWebhook: () => ({ type: 'checkout.session.completed', data: { object: session } }),
  webhookError: () => ({ status: 400 }),
})
const req = { text: async () => '{}', headers: new Headers({ 'stripe-signature': 'x' }) }

for (const [nome, note] of [
  ['nota ritirata dopo il pagamento', { price: 5, currency: 'CHF', status: 'REJECTED' }],
  ['prezzo cambiato dopo il pagamento', { price: 7, currency: 'CHF', status: 'APPROVED' }],
  ['nota eliminata', null],
]) {
  test(`${nome}: nessun accesso e risposta non-2xx (ritentabile, visibile in Stripe)`, async () => {
    const upserts = []
    const { POST } = await load(note, upserts)
    const r = await POST(req)
    assert.equal(upserts.length, 0)
    assert.ok(r.status >= 400, `status ${r.status}`)
  })
}

test('sessione corrispondente: acquisto ACTIVE e 200', async () => {
  const upserts = []
  const { POST } = await load({ price: 5, currency: 'CHF', status: 'APPROVED' }, upserts)
  const r = await POST(req)
  assert.equal(r.status, 200)
  assert.equal(upserts[0].create.purchaseStatus, 'ACTIVE')
})

// Checkout Stripe delle note: senza riconciliazione durevole resta spento salvo STRIPE_NOTES_CHECKOUT=1.
test('checkout Stripe note disabilitato di default: 503 e nessuna sessione creata', async () => {
  let created = 0
  const getStripe = () => ({ checkout: { sessions: { create: async () => { created++; return { url: 'u' } } } } })
  const prisma = { note: { findUnique: async () => ({ id: 'n', title: 't', price: 5, currency: 'CHF', status: 'APPROVED' }) } }
  const { POST } = await route('../src/app/api/notes/purchase/route.js', ['POST'], {
    NextResponse, prisma, getStripe, DEV_LOGIN: false, auth: async () => ({ user: { id: 'u' } }),
  })
  const r = await POST({ json: async () => ({ noteId: 'n' }) })
  assert.equal(r.status, 503)
  assert.equal(created, 0)
})

// Corsa con /pay: la riga Purchase esiste già (P2002) mentre il webhook valido arriva -> deve diventare ACTIVE, non perdersi con 200.
test('P2002 con acquisto P2P in attesa: il pagamento Stripe valido lo porta ad ACTIVE', async () => {
  const updates = []
  const { POST } = await route('../src/app/api/notes/webhook/route.js', ['POST'], {
    NextResponse,
    prisma: {
      note: { findUnique: async () => ({ price: 5, currency: 'CHF', status: 'APPROVED' }) },
      user: { findUnique: async () => ({ id: 'u' }) },
      purchase: {
        upsert: async () => { const e = new Error('dup'); e.code = 'P2002'; throw e },
        updateMany: async (a) => { updates.push(a); return { count: 1 } },
      },
    },
    verifyWebhook: () => ({ type: 'checkout.session.completed', data: { object: session } }),
    webhookError: () => ({ status: 400 }),
  })
  const r = await POST(req)
  assert.equal(r.status, 200)
  assert.equal(updates.length, 1)
  assert.equal(updates[0].data.purchaseStatus, 'ACTIVE')
  assert.deepEqual(updates[0].where, { userId: 'u', noteId: 'n' })
})
