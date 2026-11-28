// Offline: il viewer (pdf.js) apre solo PDF, quindi l'upload delle note deve rifiutare gli altri formati.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

async function route(path, names, deps) {
  let code = await readFile(new URL(path, import.meta.url), 'utf8')
  code = code.replace(/^import .*$/gm, '').replace(/export async function /g, 'async function ')
  return new Function(...Object.keys(deps), `${code}\nreturn {${names.join(',')}}`)(...Object.values(deps))
}
const NextResponse = { json: (body, options = {}) => ({ body, status: options.status ?? 200 }) }

const load = (created) => route('../src/app/api/notes/upload/route.js', ['POST'], {
  NextResponse,
  nanoid: () => 'synthetic',
  auth: async () => ({ user: { email: 'u@test.local' } }),
  prisma: (() => {
    const tx = { $executeRaw: async () => {}, note: { count: async () => 0, create: async (a) => { created.push(a); return { id: 'n', ...a.data } } } }
    return { user: { findUnique: async () => ({ id: 'u' }) }, $transaction: (fn) => fn(tx) }
  })(),
})
const body = (contentType, fileName) => ({ json: async () => ({ title: 't', fileName, contentType, price: 0 }) })

for (const [mime, name] of [['image/jpeg', 'a.jpg'], ['image/png', 'a.png'], ['image/webp', 'a.webp']]) {
  test(`upload nota ${mime} rifiutato (il viewer non lo apre): 422 e nessuna nota creata`, async () => {
    const created = []
    const { POST } = await load(created)
    const r = await POST(body(mime, name))
    assert.equal(r.status, 422)
    assert.equal(created.length, 0)
  })
}

test('upload nota PDF accettato', async () => {
  const created = []
  const { POST } = await load(created)
  const r = await POST(body('application/pdf', 'a.pdf'))
  assert.ok(r.status < 300, `status ${r.status}`)
  assert.equal(created.length, 1)
})

test('la pagina di upload accetta solo .pdf', async () => {
  const src = await readFile(new URL('../src/app/appunti/upload/page.jsx', import.meta.url), 'utf8')
  assert.match(src, /const ACCEPTED = '\.pdf'/)
})
