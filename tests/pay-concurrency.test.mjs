// Offline: POST /pay. (1) invii concorrenti non scrivono più ricevute su S3; (2) il corpo si legge PRIMA della transazione
// (un client lento non tiene connessione DB né lock); (3) lock timeout = 429 senza PUT; (4) transazione fallita dopo il PUT = ricevuta tracciata nel log.
// Il lock è modellato SOLO dalla query advisory ($executeRaw con pg_advisory_xact_lock): senza quella chiamata nella route non c'è serializzazione.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

async function route(path, names, deps, patch = (c) => c) {
  let code = await readFile(new URL(path, import.meta.url), 'utf8')
  code = patch(code.replace(/^import .*$/gm, '').replace(/export async function /g, 'async function '))
  return new Function(...Object.keys(deps), `${code}\nreturn {${names.join(',')}}`)(...Object.values(deps))
}
const NextResponse = { json: (body, options = {}) => ({ body, status: options.status ?? 200 }) }
class PutObjectCommand { constructor(input) { this.input = input } }
const auth = async () => ({ user: { id: 'u' } })
const tick = () => new Promise((r) => setImmediate(r))

function mkDb(opts = {}) {
  const state = { puts: 0, purchases: new Map(), events: [] }
  let held = Promise.resolve()   // advisory lock: chi lo chiede attende la fine della transazione precedente che lo tiene
  const store = {
    note: { findUnique: async () => ({ id: 'n', status: 'APPROVED', price: 5, currency: 'CHF', author: { id: 'a' } }) },
    purchase: {
      findUnique: async () => { await tick(); return state.purchases.get('u:n') ?? null },
      create: async ({ data }) => { await tick(); if (state.purchases.has('u:n')) { const e = new Error('dup'); e.code = 'P2002'; throw e } state.purchases.set('u:n', { ...data }); return { id: 'p', purchaseStatus: data.purchaseStatus } },
      updateMany: async () => ({ count: 1 }),
      count: async ({ where }) => [...state.purchases.values()].filter((p) => p.purchaseStatus === where.purchaseStatus).length,
    },
  }
  const prisma = {
    ...store,
    $transaction: async (fn) => {
      state.events.push('tx-start')
      let release; const mine = new Promise((r) => (release = r))
      const tx = { ...store, $executeRaw: async (strings) => {
        const sql = strings.join('?')
        if (!/pg_advisory_xact_lock/.test(sql)) return            // es. SET LOCAL lock_timeout: nessun lock
        if (opts.lockTimeout) { const e = new Error('canceling statement due to lock timeout'); e.meta = { code: '55P03' }; throw e }
        const prev = held; held = mine; await prev
      } }
      try { const r = await fn(tx); if (opts.commitFails) throw new Error('commit failed'); return r } finally { release() }
    },
  }
  const getS3 = () => ({ send: async () => { await tick(); state.puts++ } })
  return { state, prisma, getS3 }
}
const req = (db) => ({ formData: async () => {
  db.state.events.push('form-start'); await tick(); db.state.events.push('form-end')
  return { get: () => ({ type: 'application/pdf', size: 4, arrayBuffer: async () => Buffer.from('%PDF-1.4\n%%EOF') }) }
} })
const load = (db, patch) => route('../src/app/api/notes/[id]/pay/route.js', ['POST'], { NextResponse, auth, prisma: db.prisma, PutObjectCommand, getS3: db.getS3, BUCKET: () => 'test', matchesMagic: () => true, nanoid: () => 'k' }, patch)

test('5 invii concorrenti sulla stessa nota: una sola ricevuta scritta, un solo 201, gli altri 409', async () => {
  const db = mkDb(); const { POST } = await load(db)
  const rs = await Promise.all(Array.from({ length: 5 }, () => POST(req(db), { params: { id: 'n' } })))
  assert.equal(db.state.puts, 1, 'ricevute scritte su S3')
  assert.equal(rs.filter((r) => r.status === 201).length, 1)
  assert.equal(rs.filter((r) => r.status === 409).length, 4)
})

test('sanity del mock: senza advisory lock nella route la race si manifesta (il test non è tautologico)', async () => {
  const db = mkDb(); const { POST } = await load(db, (c) => c.replace(/await tx\.\$executeRaw`[^`]*pg_advisory_xact_lock[^`]*`/, ''))
  await Promise.all(Array.from({ length: 5 }, () => POST(req(db), { params: { id: 'n' } })))
  assert.ok(db.state.puts > 1, `puts=${db.state.puts}`)
})

test('il corpo della richiesta è letto PRIMA di aprire la transazione (nessuna connessione/lock tenuti da un client lento)', async () => {
  const db = mkDb(); const { POST } = await load(db)
  await POST(req(db), { params: { id: 'n' } })
  assert.ok(db.state.events.indexOf('form-end') < db.state.events.indexOf('tx-start'), db.state.events.join(','))
})

test('lock non ottenuto entro lock_timeout: 429, nessuna ricevuta scritta', async () => {
  const db = mkDb({ lockTimeout: true }); const { POST } = await load(db)
  const r = await POST(req(db), { params: { id: 'n' } })
  assert.equal(r.status, 429)
  assert.equal(db.state.puts, 0)
})

test('transazione fallita dopo il PUT: errore propagato e ricevuta tracciata nel log per la riconciliazione', async () => {
  const db = mkDb({ commitFails: true }); const { POST } = await load(db)
  const logs = []; const orig = console.error; console.error = (...a) => logs.push(a.join(' '))
  try { await assert.rejects(POST(req(db), { params: { id: 'n' } }), /commit failed/) } finally { console.error = orig }
  assert.equal(db.state.puts, 1)
  assert.ok(logs.some((l) => l.includes('payment-receipts/u/n_k.pdf')), logs.join(' | '))
})
