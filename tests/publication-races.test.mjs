// Offline deterministic route regression: synthetic in-memory DB and S3, no services.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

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
const auth = async () => ({ user: { id: 'synthetic-user' } })

test('ricevuta tardiva non revoca approvazione concorrente', async () => {
  let state = 'PENDING_RECEIPT'
  const prisma = {
    note: { findUnique: async () => ({ id: 'n', status: 'APPROVED', price: 5, currency: 'CHF', author: { id: 'a' } }) },
    purchase: {
      findUnique: async () => ({ id: 'p', purchaseStatus: state }),
      upsert: async ({ update }) => { state = update.purchaseStatus; return { id: 'p', purchaseStatus: state } },
      updateMany: async ({ where, data }) => { if (state !== where.purchaseStatus) return { count: 0 }; state = data.purchaseStatus; return { count: 1 } },
    },
  }
  const getS3 = () => ({ send: async () => { state = 'ACTIVE' } })
  const { POST } = await route('../src/app/api/notes/[id]/pay/route.js', ['POST'], { NextResponse, auth, prisma, PutObjectCommand, DeleteObjectCommand, getS3, BUCKET: () => 'test', matchesMagic: () => true, nanoid: () => 'synthetic' })
  const receipt = { type: 'application/pdf', size: 4, arrayBuffer: async () => Buffer.from('%PDF') }
  const result = await POST({ formData: async () => ({ get: () => receipt }) }, { params: { id: 'n' } })
  assert.equal(state, 'ACTIVE')
  assert.notEqual(result.status, 201)
})

test('un upload tardivo non sovrascrive il file approvato', async () => {
  let status = 'PENDING_APPROVAL', object = Buffer.from('%PDF-approved')
  const prisma = { note: { findFirst: async () => status === 'PENDING_APPROVAL' ? { mimeType: 'application/pdf' } : null } }
  const getS3 = () => ({ send: async ({ input }) => {
    if (input.IfNoneMatch === '*' && object) { const e = new Error('PreconditionFailed'); e.name = 'PreconditionFailed'; throw e }
    object = input.Body
  } })
  const { PUT } = await route('../src/app/api/storage/proxy/route.js', ['PUT'], { NextResponse, auth, prisma, PutObjectCommand, getS3, BUCKET: () => 'test', matchesMagic: () => true })
  const body = Buffer.from('%PDF-replacement')
  const req = { url: 'http://localhost/?key=synthetic', headers: new Headers({ 'content-length': String(body.length) }), arrayBuffer: async () => { status = 'APPROVED'; return body } }
  const result = await PUT(req)
  assert.notEqual(result.status, 200)
  assert.equal(object.toString(), '%PDF-approved')
})
