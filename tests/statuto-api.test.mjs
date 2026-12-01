// Offline: rotte dello statuto (upload admin con limiti, puntatore con controllo di versione, download pubblico)
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { matchesMagic } from '../src/lib/filetype.js'
import { readCapped } from '../src/lib/adminutil.mjs'
import * as statuto from '../src/lib/statuto.mjs'

async function route(path, names, deps) {
  let code = await readFile(new URL(path, import.meta.url), 'utf8')
  code = code.replace(/^import .*$/gm, '').replace(/export async function /g, 'async function ')
  return new Function(...Object.keys(deps), `${code}\nreturn {${names.join(',')}}`)(...Object.values(deps))
}
const NextResponse = { json: (body, options = {}) => ({ body, status: options.status ?? 200 }) }
const PDF = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n')
const T0 = new Date('2026-11-29T10:00:00.000Z')
const ver = (key) => ({ key, name: 's.pdf', size: 1, sha256: 'ab'.repeat(32), uploadedAt: '2026-11-29T09:00:00.000Z', uploadedBy: 'a@b' })

function db(row = null) {
  const s = { row }
  const project = {
    findUnique: async () => s.row,
    create: async ({ data }) => (s.row = { slug: data.slug, content: data.content, updatedAt: T0 }),
    update: async ({ data }) => (s.row = { ...s.row, ...data, updatedAt: new Date(s.row.updatedAt.getTime() + 1000) }),
  }
  return { s, prisma: { project, $transaction: async (fn) => fn({ project, $executeRaw: async () => 1 }) } }
}

function admin({ prisma, put = async () => ({}), allow = true, session = { user: { email: 'admin@assuml.test' } } }) {
  const sent = []
  class PutObjectCommand { constructor(input) { this.input = input } }
  const deps = {
    NextResponse, createHash, PutObjectCommand, prisma,
    requireAdmin: async () => session,
    getS3: () => ({ send: async (cmd) => { sent.push(cmd.input); return put(cmd.input) } }), BUCKET: () => 'b',
    matchesMagic, reserve: () => (allow ? {} : null), clientIp: () => '1.2.3.4', isLoopback: () => false, readCapped, ...statuto,
  }
  return { sent, load: () => route('../src/app/api/admin/statuto/route.js', ['POST', 'PATCH'], deps) }
}

const req = ({ body = PDF, type = 'application/pdf', len = body.length, expected = '', name = 'Statuto%202026.pdf', stream } = {}) => ({
  headers: new Headers({ 'content-type': type, ...(len != null ? { 'content-length': String(len) } : {}), 'x-expected-updated-at': expected, 'x-file-name': name }),
  body: stream ?? new Blob([body]).stream(),
})
const jreq = (obj) => ({ headers: new Headers({ 'content-type': 'application/json' }), body: new Blob([JSON.stringify(obj)]).stream() })

test('POST: primo caricamento crea la versione attuale con PUT condizionale', async () => {
  const { s, prisma } = db()
  const a = admin({ prisma })
  const { POST } = await a.load()
  const r = await POST(req())
  assert.equal(r.status, 201)
  assert.match(r.body.state.current, /^statuto\/\d{8}T\d{6}Z-[0-9a-f]{8}\.pdf$/)
  assert.equal(r.body.state.versions[0].name, 'Statuto 2026.pdf')
  assert.equal(r.body.state.versions[0].sha256, createHash('sha256').update(PDF).digest('hex'))
  assert.equal(r.body.state.versions[0].uploadedBy, 'admin@assuml.test')
  assert.equal(a.sent[0].IfNoneMatch, '*')
  assert.equal(a.sent[0].ContentType, 'application/pdf')
  assert.equal(r.body.updatedAt, T0.toISOString())
  assert.equal(s.row.slug, 'statuto')
})

test('POST: tipo, dimensione e magic bytes controllati prima di scrivere', async () => {
  const { prisma } = db()
  const a = admin({ prisma })
  const { POST } = await a.load()
  assert.equal((await POST(req({ type: 'image/png' }))).status, 415)
  const never = new ReadableStream({ pull() { throw new Error('il corpo non va letto') } })
  assert.equal((await POST(req({ len: 11 * 1024 * 1024, stream: never }))).status, 413)
  assert.equal((await POST(req({ len: null }))).status, 411)
  const big = new Blob([new Uint8Array(10 * 1024 * 1024 + 1)]).stream()
  assert.equal((await POST(req({ len: 100, stream: big }))).status, 413)
  assert.equal((await POST(req({ body: Buffer.from('non un pdf') }))).status, 415)
  assert.equal(a.sent.length, 0)
})

test('POST: versione attesa diversa = 409 senza scrivere; limite di frequenza = 429', async () => {
  const { prisma } = db({ slug: 'statuto', content: { current: null, versions: [] }, updatedAt: T0 })
  const a = admin({ prisma })
  const { POST } = await a.load()
  assert.equal((await POST(req({ expected: '' }))).status, 409)
  assert.equal(a.sent.length, 0)
  assert.equal((await POST(req({ expected: T0.toISOString() }))).status, 201)
  const limited = await admin({ prisma, allow: false }).load()
  assert.equal((await limited.POST(req())).status, 429)
})

test('POST: 412 dallo storage = 409, altri errori = 502; chi non è admin non passa', async () => {
  const e412 = Object.assign(new Error('x'), { $metadata: { httpStatusCode: 412 } })
  assert.equal((await (await admin({ prisma: db().prisma, put: async () => { throw e412 } }).load()).POST(req())).status, 409)
  assert.equal((await (await admin({ prisma: db().prisma, put: async () => { throw new Error('down') } }).load()).POST(req())).status, 502)
  const denied = Response.json({ error: 'Accesso negato' }, { status: 403 })
  assert.equal((await (await admin({ prisma: db().prisma, session: denied }).load()).POST(req())).status, 403)
})

test('PATCH: sposta solo il puntatore, con controllo di versione', async () => {
  const k1 = 'statuto/20261129T090000Z-abababab.pdf', k2 = 'statuto/20261129T100000Z-cdcdcdcd.pdf'
  const { s, prisma } = db({ slug: 'statuto', content: { current: k2, versions: [ver(k2), ver(k1)] }, updatedAt: T0 })
  const { PATCH } = await admin({ prisma }).load()
  assert.equal((await PATCH(jreq({ key: k1, expectedUpdatedAt: 'vecchio' }))).status, 409)
  assert.equal((await PATCH(jreq({ key: 'statuto/20200101T000000Z-00000000.pdf', expectedUpdatedAt: T0.toISOString() }))).status, 404)
  assert.equal((await PATCH(jreq({ key: k1 }))).status, 422)
  const r = await PATCH(jreq({ key: k1, expectedUpdatedAt: T0.toISOString() }))
  assert.equal(r.status, 200)
  assert.equal(r.body.state.current, k1)
  assert.equal(s.row.content.versions.length, 2)
})

test('GET pubblico: senza versioni rimanda al PDF storico, altrimenti allegato PDF', async () => {
  const deps = (row) => ({
    prisma: { project: { findUnique: async () => row } }, BUCKET: () => 'b', GetObjectCommand: class { constructor(i) { this.input = i } },
    getS3: () => ({ send: async () => ({ Body: { transformToWebStream: () => new Blob(['pdf']).stream() }, ContentLength: 3 }) }), ...statuto,
  })
  let { GET } = await route('../src/app/api/statuto/route.js', ['GET'], deps(null))
  let r = await GET()
  assert.equal(r.status, 302)
  assert.equal(r.headers.get('location'), '/documents/statuto_AS_v151208_def.pdf')
  const k = 'statuto/20261129T090000Z-abababab.pdf'
  ;({ GET } = await route('../src/app/api/statuto/route.js', ['GET'], deps({ content: { current: k, versions: [ver(k)] } })))
  r = await GET()
  assert.equal(r.status, 200)
  assert.equal(r.headers.get('content-type'), 'application/pdf')
  assert.match(r.headers.get('content-disposition'), /attachment; filename="statuto-assuml-2026-11-29\.pdf"/)
  assert.equal(r.headers.get('x-content-type-options'), 'nosniff')
})

test('POST: un caricamento alla volta (429 mentre un altro è in corso)', async () => {
  const { prisma } = db()
  const { POST } = await admin({ prisma }).load()
  let release
  const slow = new ReadableStream({ start(c) { c.enqueue(new Uint8Array(PDF)); release = () => c.close() } })
  const first = POST(req({ stream: slow }))
  assert.equal((await POST(req())).status, 429)
  release()
  assert.equal((await first).status, 201)
})
