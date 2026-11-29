// Offline: API dei progetti (elenco, creazione, salvataggio con controllo di versione, GET pubblico limitato agli storici)
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { readCapped } from '../src/lib/adminutil.mjs'
import * as projects from '../src/lib/projects.mjs'
import { STATUTO_SLUG } from '../src/lib/statuto.mjs'

async function route(path, names, deps) {
  let code = await readFile(new URL(path, import.meta.url), 'utf8')
  code = code.replace(/^import .*$/gm, '').replace(/export async function /g, 'async function ')
  return new Function(...Object.keys(deps), `${code}\nreturn {${names.join(',')}}`)(...Object.values(deps))
}
const NextResponse = { json: (body, options = {}) => ({ body, status: options.status ?? 200 }) }

function store(initial = []) {
  const rows = new Map(initial.map(r => [r.slug, { ...r }]))
  let tick = 0
  const stamp = () => new Date(Date.UTC(2026, 10, 29, 10, 0, tick++))
  const project = {
    findMany: async () => [...rows.values()],
    findUnique: async ({ where }) => rows.get(where.slug) ?? null,
    create: async ({ data }) => {
      if (rows.has(data.slug)) throw Object.assign(new Error('unique'), { code: 'P2002' })
      const r = { ...data, updatedAt: stamp() }; rows.set(data.slug, r); return r
    },
    upsert: async ({ where, update, create }) => {
      const r = rows.has(where.slug) ? { ...rows.get(where.slug), ...update } : { ...create }
      r.updatedAt = stamp(); rows.set(where.slug, r); return r
    },
    updateMany: async ({ where, data }) => {
      const r = rows.get(where.slug)
      if (!r || r.updatedAt.getTime() !== where.updatedAt.getTime()) return { count: 0 }
      rows.set(where.slug, { ...r, ...data, updatedAt: stamp() }); return { count: 1 }
    },
  }
  return { rows, prisma: { project } }
}
const deps = (prisma, session = { user: { email: 'a@assuml.test' } }) => ({ NextResponse, prisma, requireAdmin: async () => session, readCapped, ...projects, STATUTO_SLUG })
const jreq = (obj, raw) => ({ headers: new Headers({ 'content-type': 'application/json' }), body: new Blob([raw ?? JSON.stringify(obj)]).stream() })
const ctx = (slug) => ({ params: Promise.resolve({ slug }) })
const list = (p, s) => route('../src/app/api/admin/projects/route.js', ['GET', 'POST'], deps(p, s))
const one = (p, s) => route('../src/app/api/admin/projects/[slug]/route.js', ['GET', 'PATCH'], deps(p, s))

test('POST: crea con slug dal nome; 409 se esiste; 422 se riservato o non valido; 413 e 400', async () => {
  const { rows, prisma } = store()
  const { POST } = await list(prisma)
  const r = await POST(jreq({ name: 'Coro di Natale' }))
  assert.equal(r.status, 201)
  assert.equal(r.body.slug, 'coro-di-natale')
  assert.equal(rows.get('coro-di-natale').content.published, false)
  assert.equal((await POST(jreq({ name: 'Altro', slug: 'coro-di-natale' }))).status, 409)
  assert.equal((await POST(jreq({ name: 'X', slug: 'statuto' }))).status, 422)
  assert.equal((await POST(jreq({ name: 'X', slug: 'Non Valido' }))).status, 422)
  assert.equal((await POST(jreq({ name: '' }))).status, 422)
  assert.equal((await POST(jreq(null, 'x'.repeat(5000)))).status, 413)
  assert.equal((await POST(jreq(null, '{rotto'))).status, 400)
})

test('GET elenco: solo admin; i due storici sempre presenti, statuto escluso', async () => {
  const { prisma } = store([{ slug: 'statuto', content: {}, updatedAt: new Date() }])
  const { GET } = await list(prisma)
  assert.deepEqual((await GET()).body.map(p => p.slug), ['cisiamo', 'ramificazioni'])
  const denied = await list(prisma, Response.json({}, { status: 403 }))
  assert.equal((await denied.GET()).status, 403)
})

test('GET [slug] pubblico: solo i due progetti storici', async () => {
  const { prisma } = store([
    { slug: 'cisiamo', content: { a: 1 }, updatedAt: new Date() },
    { slug: 'statuto', content: { current: 'x' }, updatedAt: new Date() },
    { slug: 'bozza', content: { name: 'B' }, updatedAt: new Date() },
  ])
  const { GET } = await one(prisma)
  assert.deepEqual((await GET({}, ctx('cisiamo'))).body, { a: 1 })
  assert.deepEqual((await GET({}, ctx('statuto'))).body, {})
  assert.deepEqual((await GET({}, ctx('bozza'))).body, {})
})

test('PATCH storico: il corpo resta il contenuto (editor esistenti invariati)', async () => {
  const { rows, prisma } = store()
  const { PATCH } = await one(prisma)
  const r = await PATCH(jreq({ hero: { title: 'CiSiamo' } }), ctx('cisiamo'))
  assert.equal(r.status, 200)
  assert.deepEqual(rows.get('cisiamo').content, { hero: { title: 'CiSiamo' } })
  assert.equal((await PATCH(jreq([1, 2]), ctx('cisiamo'))).status, 422)
})

test('PATCH generico: validazione, controllo di versione, statuto e slug protetti', async () => {
  const at = new Date('2026-11-29T09:00:00.000Z')
  const { rows, prisma } = store([{ slug: 'coro', content: { name: 'Coro' }, updatedAt: at }])
  const { PATCH } = await one(prisma)
  assert.equal((await PATCH(jreq({ content: { name: 'Coro', links: [{ label: 'x', url: 'javascript:alert(1)' }] }, expectedUpdatedAt: at.toISOString() }), ctx('coro'))).status, 422)
  assert.equal((await PATCH(jreq({ content: { name: 'Coro' }, expectedUpdatedAt: '2020-01-01T00:00:00.000Z' }), ctx('coro'))).status, 409)
  assert.equal((await PATCH(jreq({ content: { name: 'Coro' } }), ctx('coro'))).status, 422)
  const ok = await PATCH(jreq({ content: { name: 'Coro nuovo', published: true }, expectedUpdatedAt: at.toISOString() }), ctx('coro'))
  assert.equal(ok.status, 200)
  assert.equal(rows.get('coro').content.name, 'Coro nuovo')
  assert.notEqual(ok.body.updatedAt, at.toISOString())
  assert.equal((await PATCH(jreq({ content: { name: 'Y' }, expectedUpdatedAt: at.toISOString() }), ctx('manca'))).status, 404)
  assert.equal((await PATCH(jreq({ current: 'x' }), ctx('statuto'))).status, 403)
  assert.equal((await PATCH(jreq({}), ctx('../x'))).status, 422)
  assert.equal((await PATCH(jreq(null, 'x'.repeat(200001)), ctx('coro'))).status, 413)
})
