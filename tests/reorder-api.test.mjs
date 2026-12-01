// Offline: rotta di riordino (ruolo, tetto, validazione, transazione tutto o niente, progetti nel JSON)
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { readCapped } from '../src/lib/adminutil.mjs'
import { parseReorder, orderValues } from '../src/lib/reorder.mjs'

const NextResponse = { json: (body, options = {}) => ({ body, status: options.status ?? 200 }) }

async function load({ admin = true, existing = ['a', 'b', 'c'], projects = { coro: { name: 'Coro', heroPara1: 'storico' } } } = {}) {
  const writes = []
  let committed = false
  const model = { updateMany: async ({ where, data }) => { writes.push([where.id, data.order]); return { count: existing.includes(where.id) ? 1 : 0 } } }
  const tx = {
    $executeRaw: async (s, v) => { writes.push(['lock', v]) },
    committeeMember: model, guidaSection: model, shopItem: model, convention: model,
    project: {
      findUnique: async ({ where }) => (Object.hasOwn(projects, where.slug) ? { content: projects[where.slug] } : null),
      update: async ({ where, data }) => { writes.push([where.slug, data.content]); return {} },
    },
  }
  const prisma = { $transaction: async (fn) => { const r = await fn(tx); committed = true; return r } }
  let code = await readFile(new URL('../src/app/api/admin/reorder/route.js', import.meta.url), 'utf8')
  code = code.replace(/^import .*$/gm, '').replace(/export async function /g, 'async function ')
  const deps = { NextResponse, prisma, readCapped, parseReorder, orderValues, requireAdmin: async () => (admin ? { user: {} } : new Response(null, { status: 401 })) }
  const { PATCH } = new Function(...Object.keys(deps), `${code}\nreturn { PATCH }`)(...Object.values(deps))
  return { PATCH, writes, committed: () => committed }
}
const jreq = (obj) => ({ body: new Blob([typeof obj === 'string' ? obj : JSON.stringify(obj)]).stream() })

test('senza ruolo admin, corpo troppo grande o non valido: nessuna scrittura', async () => {
  const a = await load({ admin: false })
  assert.equal((await a.PATCH(jreq({ kind: 'member', ids: ['a'] }))).status, 401)
  const b = await load()
  assert.equal((await b.PATCH(jreq('x'.repeat(70000)))).status, 413)
  assert.equal((await b.PATCH(jreq('{no'))).status, 400)
  assert.equal((await b.PATCH(jreq({ kind: 'event', ids: ['a'] }))).status, 422)
  assert.equal((await b.PATCH(jreq({ kind: 'member', ids: ['a', 'a'] }))).status, 422)
  assert.equal(a.writes.length + b.writes.length, 0)
})

test('ordine salvato 10, 20, 30 sotto lock; una voce sparita = 404 e transazione annullata', async () => {
  const a = await load()
  const r = await a.PATCH(jreq({ kind: 'member', ids: ['c', 'a', 'b'] }))
  assert.equal(r.status, 200)
  assert.deepEqual(a.writes, [['lock', 'reorder:member'], ['c', 10], ['a', 20], ['b', 30]])
  assert.equal(a.committed(), true)
  const b = await load()
  assert.equal((await b.PATCH(jreq({ kind: 'shop', ids: ['a', 'zz'] }))).status, 404)
  assert.equal(b.committed(), false)
})

test('progetti: cambia solo order nel JSON, il resto del contenuto resta', async () => {
  const a = await load()
  assert.equal((await a.PATCH(jreq({ kind: 'project', ids: ['coro'] }))).status, 200)
  assert.deepEqual(a.writes.at(-1), ['coro', { name: 'Coro', heroPara1: 'storico', order: 10 }])
  assert.equal((await a.PATCH(jreq({ kind: 'project', ids: ['coro', 'manca'] }))).status, 404)
  assert.equal((await a.PATCH(jreq({ kind: 'project', ids: ['statuto'] }))).status, 422)
})
