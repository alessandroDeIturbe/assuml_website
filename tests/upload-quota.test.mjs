// Offline: un utente autenticato non può creare note/oggetti senza limite (saturazione storage).
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

async function route(path, names, deps) {
  let code = await readFile(new URL(path, import.meta.url), 'utf8')
  code = code.replace(/^import .*$/gm, '').replace(/export async function /g, 'async function ')
  return new Function(...Object.keys(deps), `${code}\nreturn {${names.join(',')}}`)(...Object.values(deps))
}
const NextResponse = { json: (body, options = {}) => ({ body, status: options.status ?? 200 }) }

// DB sintetico in memoria. La serializzazione arriva SOLO da $executeRaw (= pg_advisory_xact_lock):
// mutex tenuto fino a fine transazione. Se la route non prende il lock, le transazioni si interfogliano e il tetto salta.
function load(rows) {
  let held = Promise.resolve()
  const base = {
    note: {
      count: async ({ where }) => { await Promise.resolve(); return rows.filter(n => (!where.status || n.status === where.status) && (!where.createdAt || n.createdAt >= where.createdAt.gte)).length },
      create: async ({ data }) => { await Promise.resolve(); const n = { id: `n${rows.length}`, createdAt: new Date(), ...data }; rows.push(n); return n },
    },
  }
  const prisma = {
    user: { findUnique: async () => ({ id: 'u' }) },
    $transaction: async (fn) => {
      let release; const mine = new Promise(r => (release = r))
      const tx = { ...base, $executeRaw: async () => { const prev = held; held = prev.then(() => mine); await prev } }
      try { return await fn(tx) } finally { release() }
    },
  }
  return route('../src/app/api/notes/upload/route.js', ['POST'], { NextResponse, nanoid: () => 'k', auth: async () => ({ user: { email: 'u@test.local' } }), prisma })
}
const req = { json: async () => ({ title: 't', fileName: 'a.pdf', contentType: 'application/pdf', price: 0 }) }

test('20 richieste concorrenti dello stesso utente: al massimo 5 note in attesa, le altre 429', async () => {
  const rows = []
  const { POST } = await load(rows)
  const rs = await Promise.all(Array.from({ length: 20 }, () => POST(req)))
  assert.equal(rs.filter(r => r.status === 201).length, 5)
  assert.equal(rs.filter(r => r.status === 429).length, 15)
  assert.equal(rows.length, 5)
})

test('tetto giornaliero: 10 note nelle ultime 24 h anche se già moderate', async () => {
  const rows = Array.from({ length: 10 }, (_, i) => ({ id: `o${i}`, status: i % 2 ? 'APPROVED' : 'REJECTED', createdAt: new Date() }))
  const { POST } = await load(rows)
  assert.equal((await POST(req)).status, 429)
  assert.equal(rows.length, 10)
})

test('note vecchie (>24 h) e già moderate non bloccano un nuovo upload', async () => {
  const old = new Date(Date.now() - 25 * 3600 * 1000)
  const rows = Array.from({ length: 10 }, (_, i) => ({ id: `o${i}`, status: 'APPROVED', createdAt: old }))
  const { POST } = await load(rows)
  assert.equal((await POST(req)).status, 201)
})
