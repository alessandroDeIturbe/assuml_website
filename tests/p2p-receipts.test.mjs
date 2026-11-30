import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { parseReview, reviewUpdate } from '../src/lib/purchases.mjs'

async function route(path, names, deps) {
  let code = await readFile(new URL(path, import.meta.url), 'utf8')
  code = code.replace(/^import .*$/gm, '').replace(/export async function /g, 'async function ')
  // la route pay lavora in una transazione per utente: i mock espongono un passthrough sintetico (nessun lock reale offline)
  const p = deps.prisma
  if (p && !p.$transaction) { p.$executeRaw ??= async () => {}; p.$transaction = (fn) => fn(p); if (p.purchase) p.purchase.count ??= async () => 0 }
  return new Function(...Object.keys(deps), `${code}\nreturn {${names.join(',')}}`)(...Object.values(deps))
}
const NextResponse = { json: (body, options = {}) => ({ body, status: options.status ?? 200 }) }
class PutObjectCommand { constructor(input) { this.input = input } }
class DeleteObjectCommand { constructor(input) { this.input = input } }
const auth = async () => ({ user: { id: 'user' } })
const receipt = { type: 'application/pdf', size: 4, arrayBuffer: async () => Buffer.from('%PDF') }
const req = { formData: async () => ({ get: () => receipt }) }
const params = { params: { id: 'note' } }

test('una ricevuta in attesa non viene sostituita né caricata', async () => {
  let uploads = 0, updates = 0
  const prisma = { note: { findUnique: async () => ({ status: 'APPROVED', price: 5, currency: 'CHF' }) }, purchase: { findUnique: async () => ({ purchaseStatus: 'PENDING_APPROVAL' }), updateMany: async () => { updates++; return { count: 1 } } } }
  const { POST } = await route('../src/app/api/notes/[id]/pay/route.js', ['POST'], { NextResponse, auth, prisma, PutObjectCommand, DeleteObjectCommand, getS3: () => ({ send: async () => { uploads++ } }), BUCKET: () => 'test', matchesMagic: () => true, nanoid: () => 'random' })
  assert.equal((await POST(req, params)).status, 409)
  assert.equal(uploads, 0); assert.equal(updates, 0)
})

test('approvazione richiede la chiave della ricevuta esaminata', async () => {
  let state = 'PENDING_APPROVAL', key = 'payment-receipts/replacement'
  const prisma = { purchase: {
    updateMany: async ({ where }) => { if (state !== where.purchaseStatus || (where.receiptKey !== undefined && key !== where.receiptKey)) return { count: 0 }; state = 'ACTIVE'; return { count: 1 } },
    findUnique: async () => ({ purchaseStatus: state }),
  } }
  const { PATCH } = await route('../src/app/api/admin/purchases/[id]/route.js', ['PATCH'], { NextResponse, prisma, requireAdmin: async () => ({}), parseReview, reviewUpdate })
  const result = await PATCH({ json: async () => ({ expectedReceiptKey: 'payment-receipts/examined' }) }, { params: { id: 'p' } })
  assert.equal(result.status, 409)
  assert.equal(state, 'PENDING_APPROVAL')
  const success = await PATCH({ json: async () => ({ expectedReceiptKey: key }) }, { params: { id: 'p' } })
  assert.equal(success.status, 200)
})

test('invii ripetuti sono limitati prima di leggere il corpo', async () => {
  let reads = 0
  const prisma = { note: { findUnique: async () => ({ status: 'APPROVED', price: 5, currency: 'CHF' }) }, purchase: { findUnique: async () => null, create: async () => ({ purchaseStatus: 'PENDING_APPROVAL' }) } }
  const { POST } = await route('../src/app/api/notes/[id]/pay/route.js', ['POST'], { NextResponse, auth, prisma, PutObjectCommand, DeleteObjectCommand, getS3: () => ({ send: async () => {} }), BUCKET: () => 'test', matchesMagic: () => true, nanoid: () => 'random' })
  const request = { formData: async () => { reads++; return { get: () => receipt } } }
  let result
  for (let i = 0; i < 12; i++) result = await POST(request, params)
  assert.equal(result.status, 429)
  assert.ok(reads < 12)
})

for (const mode of ['create', 'updateMany']) {
  test(`commit DB incerto ${mode}: ricevuta conservata e allerta registrata`, async () => {
    const objects = new Map(), alerts = []
    let committed
    const prisma = { note: { findUnique: async () => ({ status: 'APPROVED', price: 5, currency: 'CHF' }) }, purchase: {
      findUnique: async () => mode === 'create' ? null : { purchaseStatus: 'PENDING_RECEIPT' },
      [mode]: async ({ data }) => { committed = data.receiptKey; throw new Error('risposta DB persa dopo commit') },
    } }
    const getS3 = () => ({ send: async command => {
      if (command instanceof PutObjectCommand) objects.set(command.input.Key, command.input.Body)
      else if (command instanceof DeleteObjectCommand) objects.delete(command.input.Key)
    } })
    const { POST } = await route('../src/app/api/notes/[id]/pay/route.js', ['POST'], { NextResponse, auth, prisma, PutObjectCommand, DeleteObjectCommand, getS3, BUCKET: () => 'test', matchesMagic: () => true, nanoid: () => 'random', console: { error: (...args) => alerts.push(args) } })
    await assert.rejects(POST(req, params), /risposta DB persa/)
    assert.ok(objects.has(committed), 'il record committato conserva la ricevuta')
    assert.ok(alerts.some(a => JSON.stringify(a).includes(committed)), 'allerta identificabile per riconciliazione')
  })
}

test('rifiuto: torna a PENDING_RECEIPT con motivo; un acquisto ACTIVE non retrocede', async () => {
  let row = { purchaseStatus: 'PENDING_APPROVAL', receiptKey: 'payment-receipts/u/n_a.pdf' }, data = null
  const prisma = { purchase: {
    updateMany: async ({ where, data: d }) => { if (row.purchaseStatus !== where.purchaseStatus || row.receiptKey !== where.receiptKey) return { count: 0 }; data = d; row = { ...row, ...d }; return { count: 1 } },
    findUnique: async () => row,
  } }
  const { PATCH } = await route('../src/app/api/admin/purchases/[id]/route.js', ['PATCH'], { NextResponse, prisma, requireAdmin: async () => ({}), parseReview, reviewUpdate })
  const body = (b) => ({ json: async () => b })
  assert.equal((await PATCH(body({ action: 'reject', expectedReceiptKey: row.receiptKey, reason: 'x' }), { params: { id: 'p' } })).status, 422)
  assert.equal((await PATCH(body({ action: 'reject', expectedReceiptKey: row.receiptKey, reason: 'Importo diverso dal prezzo' }), { params: { id: 'p' } })).status, 200)
  assert.equal(row.purchaseStatus, 'PENDING_RECEIPT')
  assert.equal(data.rejectReason, 'Importo diverso dal prezzo')
  row = { purchaseStatus: 'ACTIVE', receiptKey: 'payment-receipts/u/n_b.pdf' }
  assert.equal((await PATCH(body({ action: 'reject', expectedReceiptKey: row.receiptKey, reason: 'Ricevuta illeggibile' }), { params: { id: 'p' } })).status, 409)
  assert.equal(row.purchaseStatus, 'ACTIVE')
})

test('dopo il rifiuto il compratore può caricare una nuova ricevuta', async () => {
  let updated = null
  const prisma = { note: { findUnique: async () => ({ status: 'APPROVED', price: 5, currency: 'CHF' }) }, purchase: { findUnique: async () => ({ purchaseStatus: 'PENDING_RECEIPT' }), updateMany: async (a) => { updated = a; return { count: 1 } } } }
  const { POST } = await route('../src/app/api/notes/[id]/pay/route.js', ['POST'], { NextResponse, auth: async () => ({ user: { id: 'other-user' } }), prisma, PutObjectCommand, DeleteObjectCommand, getS3: () => ({ send: async () => {} }), BUCKET: () => 'test', matchesMagic: () => true, nanoid: () => 'random' })
  assert.equal((await POST(req, params)).status, 201)
  assert.equal(updated.where.purchaseStatus, 'PENDING_RECEIPT')
  assert.equal(updated.data.purchaseStatus, 'PENDING_APPROVAL')
})
