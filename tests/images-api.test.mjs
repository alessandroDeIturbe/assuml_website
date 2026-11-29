// Offline: upload admin delle immagini (ruolo, tipo, dimensione, magic bytes, chiave del server) e lettura pubblica (solo img/)
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { matchesMagic } from '../src/lib/filetype.js'
import { readCapped } from '../src/lib/adminutil.mjs'
import { IMG_TYPES, IMG_NAME_RE, IMG_MIME, MAX_IMAGE_BYTES, imageKey, imageUrl } from '../src/lib/collections.mjs'

async function route(path, names, deps) {
  let code = await readFile(new URL(path, import.meta.url), 'utf8')
  code = code.replace(/^import .*$/gm, '').replace(/export async function /g, 'async function ')
  return new Function(...Object.keys(deps), `${code}\nreturn {${names.join(',')}}`)(...Object.values(deps))
}
const NextResponse = { json: (body, options = {}) => ({ body, status: options.status ?? 200 }) }
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(60, 1)])
const SHA = createHash('sha256').update(JPEG).digest('hex')

function upload({ admin = true, put = async () => ({}) } = {}) {
  const sent = []
  class PutObjectCommand { constructor(input) { this.input = input } }
  const deps = {
    NextResponse, createHash, PutObjectCommand, matchesMagic, readCapped, IMG_TYPES, MAX_IMAGE_BYTES, imageKey, imageUrl, BUCKET: () => 'b',
    requireAdmin: async () => (admin ? { user: { email: 'admin@assuml.test' } } : new Response(null, { status: 403 })),
    getS3: () => ({ send: async (cmd) => { sent.push(cmd.input); return put(cmd.input) } }),
  }
  return { sent, load: () => route('../src/app/api/admin/images/route.js', ['POST'], deps) }
}
const req = ({ body = JPEG, type = 'image/jpeg', len = body.length } = {}) => ({
  headers: new Headers({ 'content-type': type, ...(len != null ? { 'content-length': String(len) } : {}) }),
  body: new Blob([body]).stream(),
})

test('POST: solo admin', async () => {
  const { POST } = await upload({ admin: false }).load()
  assert.equal((await POST(req())).status, 403)
})

test('POST: tipo, dimensione e contenuto controllati prima di scrivere', async () => {
  const a = upload()
  const { POST } = await a.load()
  assert.equal((await POST(req({ type: 'image/svg+xml' }))).status, 415)
  assert.equal((await POST(req({ type: 'text/html' }))).status, 415)
  assert.equal((await POST(req({ len: null }))).status, 411)
  assert.equal((await POST(req({ len: MAX_IMAGE_BYTES + 1 }))).status, 413)
  assert.equal((await POST(req({ body: Buffer.alloc(MAX_IMAGE_BYTES + 1, 0xff), len: 10 }))).status, 413)
  assert.equal((await POST(req({ type: 'image/png' }))).status, 415)
  assert.equal(a.sent.length, 0)
})

test('POST: chiave dal server, PUT condizionale, 412 = già presente', async () => {
  const a = upload()
  const { POST } = await a.load()
  const r = await POST(req({ type: 'image/jpeg; charset=binary' }))
  assert.equal(r.status, 201)
  assert.equal(r.body.key, `img/${SHA}.jpg`)
  assert.equal(r.body.url, `/api/img/${SHA}.jpg`)
  assert.equal(a.sent[0].Key, `img/${SHA}.jpg`)
  assert.equal(a.sent[0].IfNoneMatch, '*')
  assert.equal(a.sent[0].ContentType, 'image/jpeg')
  const dup = upload({ put: async () => { throw Object.assign(new Error('x'), { $metadata: { httpStatusCode: 412 } }) } })
  assert.equal((await (await dup.load()).POST(req())).status, 201)
  const down = upload({ put: async () => { throw Object.assign(new Error('x'), { name: 'TimeoutError', $metadata: { httpStatusCode: 500 } }) } })
  assert.equal((await (await down.load()).POST(req())).status, 502)
})

function serve(get) {
  const asked = []
  class GetObjectCommand { constructor(input) { this.input = input } }
  const deps = { GetObjectCommand, IMG_NAME_RE, IMG_MIME, BUCKET: () => 'b', getS3: () => ({ send: async (cmd) => { asked.push(cmd.input.Key); return get(cmd.input) } }) }
  return { asked, load: () => route('../src/app/api/img/[name]/route.js', ['GET'], deps) }
}
const ctx = (name) => ({ params: Promise.resolve({ name }) })

test('GET: nomi fuori formato non toccano lo storage', async () => {
  const s = serve(async () => ({}))
  const { GET } = await s.load()
  for (const bad of ['../x.jpg', `${SHA}.svg`, `${SHA.toUpperCase()}.jpg`, 'payment-receipts', '', `${SHA}.jpg/../a`, `img/${SHA}.jpg`])
    assert.equal((await GET({}, ctx(bad))).status, 404, bad)
  assert.equal(s.asked.length, 0)
})

test('GET: serve solo img/ con intestazioni sicure; assente = 404', async () => {
  const s = serve(async () => ({ Body: { transformToWebStream: () => new Blob(['x']).stream() }, ContentLength: 1 }))
  const r = await (await s.load()).GET({}, ctx(`${SHA}.png`))
  assert.equal(r.status, 200)
  assert.deepEqual(s.asked, [`img/${SHA}.png`])
  assert.equal(r.headers.get('content-type'), 'image/png')
  assert.equal(r.headers.get('x-content-type-options'), 'nosniff')
  assert.match(r.headers.get('content-security-policy'), /sandbox/)
  assert.match(r.headers.get('cache-control'), /immutable/)
  const gone = serve(async () => { throw Object.assign(new Error('x'), { name: 'NoSuchKey' }) })
  assert.equal((await (await gone.load()).GET({}, ctx(`${SHA}.jpg`))).status, 404)
  const down = serve(async () => { throw Object.assign(new Error('x'), { name: 'TimeoutError' }) })
  assert.equal((await (await down.load()).GET({}, ctx(`${SHA}.jpg`))).status, 502)
})
