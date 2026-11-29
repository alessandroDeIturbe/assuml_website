// Offline: le ricevute P2P non devono accumularsi senza limite (saturazione storage da utente autenticato).
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

async function route(path, names, deps) {
  let code = await readFile(new URL(path, import.meta.url), 'utf8')
  code = code.replace(/^import .*$/gm, '').replace(/export async function /g, 'async function ')
  return new Function(...Object.keys(deps), `${code}\nreturn {${names.join(',')}}`)(...Object.values(deps))
}
const NextResponse = { json: (body, options = {}) => ({ body, status: options.status ?? 200 }) }
class PutObjectCommand { constructor(input) { this.input = input } }
class DeleteObjectCommand { constructor(input) { this.input = input } }

// DB sintetico. La serializzazione arriva SOLO da $executeRaw (= pg_advisory_xact_lock): mutex tenuto fino a fine transazione.
// Se la route non prende il lock, le transazioni si interfogliano e vengono scritte più ricevute.
function load(purchases, puts) {
  let held = Promise.resolve()
  const base = {
    note: { findUnique: async () => ({ id: 'n', status: 'APPROVED', price: 5, currency: 'CHF', author: { id: 'a' } }) },
    purchase: {
      findUnique: async ({ where }) => { await Promise.resolve(); return purchases.find(p => p.userId === where.userId_noteId.userId && p.noteId === where.userId_noteId.noteId) ?? null },
      count: async ({ where }) => purchases.filter(p => p.userId === where.userId && p.purchaseStatus === where.purchaseStatus).length,
      create: async ({ data }) => { await Promise.resolve(); purchases.push({ ...data }); return { id: 'p', purchaseStatus: data.purchaseStatus } },
      updateMany: async () => ({ count: 1 }),
    },
  }
  const prisma = {
    ...base,
    $transaction: async (fn) => {
      let release; const mine = new Promise(r => (release = r))
      const tx = { ...base, $executeRaw: async (strings) => { if (!/pg_advisory_xact_lock/.test(strings.join('?'))) return; const prev = held; held = prev.then(() => mine); await prev } }   // solo la query advisory prende il lock (non SET LOCAL lock_timeout)
      try { return await fn(tx) } finally { release() }
    },
  }
  const getS3 = () => ({ send: async () => { await Promise.resolve(); puts.n++ } })
  const auth = async () => ({ user: { id: 'u' } })
  return route('../src/app/api/notes/[id]/pay/route.js', ['POST'], { NextResponse, auth, prisma, PutObjectCommand, DeleteObjectCommand, getS3, BUCKET: () => 'test', matchesMagic: () => true, nanoid: () => 'k' })
}
const receipt = { type: 'application/pdf', size: 4, arrayBuffer: async () => Buffer.from('%PDF') }
const req = { formData: async () => ({ get: () => receipt }) }

test('5 ricevute già in attesa di verifica: la sesta è rifiutata (429) senza scrivere su S3', async () => {
  const purchases = Array.from({ length: 5 }, (_, i) => ({ userId: 'u', noteId: 'x' + i, purchaseStatus: 'PENDING_APPROVAL' }))
  const puts = { n: 0 }
  const { POST } = await load(purchases, puts)
  const r = await POST(req, { params: { id: 'n' } })
  assert.equal(r.status, 429)
  assert.equal(puts.n, 0)
})

test('invii concorrenti dello stesso utente sulla stessa nota: una sola scrittura S3, le altre 409', async () => {
  const puts = { n: 0 }
  const { POST } = await load([], puts)
  const rs = await Promise.all(Array.from({ length: 5 }, () => POST(req, { params: { id: 'n' } })))
  assert.equal(rs.filter(r => r.status === 201).length, 1)
  assert.equal(puts.n, 1, 'nessuna ricevuta orfana')
})
