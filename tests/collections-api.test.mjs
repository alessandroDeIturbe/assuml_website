// Offline: API comuni delle voci admin (ruolo, tetto del corpo, validazione, 404, nascondere senza cancellare)
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { readCapped } from '../src/lib/adminutil.mjs'
import { KINDS, normalize } from '../src/lib/collections.mjs'

const NextResponse = { json: (body, options = {}) => ({ body, status: options.status ?? 200 }) }
const IMG = `img/${'b'.repeat(64)}.webp`

function db() {
  const calls = []
  const model = (name) => ({
    create: async ({ data }) => { calls.push([name, 'create', data]); return { id: 'n1', ...data } },
    updateMany: async ({ where, data }) => { calls.push([name, 'updateMany', where, data]); return { count: where.id === 'x1' ? 1 : 0 } },
    findUnique: async ({ where }) => ({ id: where.id, from: name }),
  })
  const prisma = Object.fromEntries(Object.values(KINDS).map(k => [k.model, model(k.model)]))
  return { calls, prisma }
}

async function api({ admin = true } = {}) {
  const d = db()
  let code = await readFile(new URL('../src/lib/collectionapi.js', import.meta.url), 'utf8')
  code = code.replace(/^import .*$/gm, '').replace(/export async function /g, 'async function ')
  const deps = { NextResponse, prisma: d.prisma, readCapped, KINDS, normalize, requireAdmin: async () => (admin ? { user: { email: 'admin@assuml.test' } } : new Response(null, { status: 401 })) }
  const fns = new Function(...Object.keys(deps), `${code}\nreturn { createItem, updateItem, archiveItem }`)(...Object.values(deps))
  return { ...fns, calls: d.calls }
}
const jreq = (obj) => ({ body: new Blob([typeof obj === 'string' ? obj : JSON.stringify(obj)]).stream() })
const params = (id) => Promise.resolve({ id })

test('senza ruolo admin: nessun accesso al DB', async () => {
  const a = await api({ admin: false })
  assert.equal((await a.createItem(jreq({ title: 'x', date: '2027-01-01' }), 'event')).status, 401)
  assert.equal((await a.updateItem(jreq({}), params('x1'), 'event')).status, 401)
  assert.equal((await a.archiveItem(params('x1'), 'event')).status, 401)
  assert.equal(a.calls.length, 0)
})

test('POST: corpo con tetto, JSON valido, schema; salva solo i campi ripuliti', async () => {
  const a = await api()
  assert.equal((await a.createItem(jreq('x'.repeat(70000)), 'event')).status, 413)
  assert.equal((await a.createItem(jreq('{non json'), 'event')).status, 400)
  assert.equal((await a.createItem(jreq({ date: '2027-01-01' }), 'event')).status, 422)
  assert.equal((await a.createItem(jreq({ name: 'A', role: 'B', photoKey: 'payment-receipts/x.jpg' }), 'member')).status, 422)
  assert.equal(a.calls.length, 0)
  const r = await a.createItem(jreq({ name: ' Felpa ', priceCents: 4500, images: [IMG], id: 'forzato', createdAt: '1999-01-01' }), 'shop')
  assert.equal(r.status, 201)
  const [model, op, data] = a.calls[0]
  assert.equal(model, 'shopItem')
  assert.equal(op, 'create')
  assert.equal(data.name, 'Felpa')
  assert.equal(data.id, undefined)
  assert.equal(data.createdAt, undefined)
  assert.deepEqual(data.images, [IMG])
})

test('PATCH: id inesistente o fuori formato = 404; esistente = riga aggiornata', async () => {
  const a = await api()
  const body = { titolo: 'Borse', corpo: 'Testo', order: 2 }
  assert.equal((await a.updateItem(jreq(body), params('nope'), 'guida')).status, 404)
  assert.equal((await a.updateItem(jreq(body), params('x'.repeat(65)), 'guida')).status, 404)
  const r = await a.updateItem(jreq(body), params('x1'), 'guida')
  assert.equal(r.status, 200)
  assert.deepEqual(r.body, { id: 'x1', from: 'guidaSection' })
  assert.equal(a.calls.at(-1)[3].order, 2)
})

test('DELETE: nasconde con active false, 404 se non esiste', async () => {
  const a = await api()
  assert.equal((await a.archiveItem(params('nope'), 'convention')).status, 404)
  const r = await a.archiveItem(params('x1'), 'convention')
  assert.equal(r.status, 200)
  assert.deepEqual(a.calls.at(-1).slice(0, 4), ['convention', 'updateMany', { id: 'x1' }, { active: false }])
})
