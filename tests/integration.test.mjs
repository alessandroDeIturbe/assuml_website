// Integrazione contro app in produzione locale + DB di TEST. Uso:
//   node --env-file=deploy/env/test.env --test tests/integration.test.mjs   (con DATABASE_URL e BASE_URL esportati)
import test from 'node:test'
import assert from 'node:assert/strict'
import Stripe from 'stripe'
import bcrypt from 'bcryptjs'
import { PrismaClient } from '@prisma/client'

const BASE = process.env.BASE_URL ?? 'http://127.0.0.1:3203'
assert.ok((process.env.DATABASE_URL ?? '').includes(`@127.0.0.1:${process.env.PG_PORT}/`) && process.env.PG_PORT, 'solo il DB locale dello stack indicato (PG_PORT)')
const PDF = (s) => `%PDF-1.4\n${s}\n%%EOF`
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3])
const prisma = new PrismaClient()
const stripe = new Stripe(process.env.STRIPE_SECRET_KEY)
const rid = Math.random().toString(36).slice(2, 8)
const NOTE_WH = process.env.STRIPE_NOTE_WEBHOOK_SECRET, DON_WH = process.env.STRIPE_WEBHOOK_SECRET

const post = (path, payload, secret, extra = {}) => {
  const body = JSON.stringify(payload)
  const sig = stripe.webhooks.generateTestHeaderString({ payload: body, secret })
  return fetch(BASE + path, { method: 'POST', body, headers: { 'stripe-signature': sig, 'content-type': 'application/json', ...extra } })
}
const evt = (type, obj) => ({ id: 'evt_' + Math.random().toString(36).slice(2), type, data: { object: obj } })
const sess = (o) => ({ id: 'cs_' + Math.random().toString(36).slice(2), mode: 'payment', payment_status: 'paid', currency: 'chf', amount_total: 1000, ...o })

const ADMIN = [['POST', '/api/admin/events'], ['POST', '/api/admin/guida'], ['POST', '/api/admin/committee'], ['GET', '/api/admin/storage'], ['GET', '/api/admin/storage/presign'], ['GET', '/api/admin/storage/download?key=x'],
  ['PATCH', '/api/admin/purchases/x'], ['PATCH', '/api/admin/notes/x/moderate'], ['DELETE', '/api/admin/events/x'],
  ['POST', '/api/admin/images'], ['POST', '/api/admin/shop'], ['PATCH', '/api/admin/shop/x'], ['PATCH', '/api/admin/events/x'], ['PATCH', '/api/admin/convenzioni/x']]
let student, other, note, pw = 'pw-' + rid
test.before(async () => {
  const hash = await bcrypt.hash(pw, 4)
  student = await prisma.user.create({ data: { email: `s_${rid}@test.local`, password: hash } })
  other = await prisma.user.create({ data: { email: `o_${rid}@test.local`, password: hash } })
  note = await prisma.note.create({ data: { title: 't', fileKey: `k/${rid}`, price: 10, currency: 'CHF', status: 'APPROVED', authorId: other.id } })
})
test.after(() => prisma.$disconnect())

const bought = (userId = student.id) => prisma.purchase.count({ where: { userId, noteId: note.id } })

test('auth configurata: providers 200 e dev-test assente', async () => {
  const r = await fetch(BASE + '/api/auth/providers'); assert.equal(r.status, 200)
  assert.equal('dev-test' in await r.json(), false)
})
test('login credenziali reale + sessione', async () => {
  const c = await fetch(BASE + '/api/auth/csrf'); const jar = c.headers.getSetCookie().map(x => x.split(';')[0]).join('; ')
  const { csrfToken } = await c.json()
  const l = await fetch(BASE + '/api/auth/callback/credentials', { method: 'POST', redirect: 'manual',
    headers: { 'content-type': 'application/x-www-form-urlencoded', cookie: jar },
    body: new URLSearchParams({ csrfToken, email: student.email, password: pw }) })
  const ck = [jar, ...l.headers.getSetCookie().map(x => x.split(';')[0])].join('; ')
  const s = await (await fetch(BASE + '/api/auth/session', { headers: { cookie: ck } })).json()
  assert.equal(s.user?.id, student.id)
  for (const [m, p] of ADMIN) assert.equal((await fetch(BASE + p, { method: m, body: m === 'GET' ? undefined : '{}', headers: { cookie: ck } })).status, 403, `${m} ${p}`)
})
test('senza sessione: 401 su rotte protette', async () => {
  for (const [m, p] of ADMIN) assert.equal((await fetch(BASE + p, { method: m, body: m === 'GET' ? undefined : '{}' })).status, 401, `${m} ${p}`)
  const r = await fetch(BASE + '/api/notes/purchase', { method: 'POST', body: '{}' }); assert.equal(r.status, 401)
})
test('webhook: firma errata e segreto vuoto -> 400, nessun acquisto', async () => {
  const e = evt('checkout.session.completed', sess({ metadata: { noteId: note.id, userId: student.id } }))
  assert.equal((await post('/api/notes/webhook', e, 'whsec_sbagliato')).status, 400)
  assert.equal((await post('/api/notes/webhook', e, '')).status, 400)   // firma forgiata con chiave vuota
  assert.equal((await post('/api/donate/webhook', e, '')).status, 400)
  assert.equal(await bought(), 0)
})
test('webhook note: unpaid / importo / valuta / nota non approvata non sbloccano', async () => {
  const m = { noteId: note.id, userId: student.id }
  // non pagata/altro modo/metadata incompleti = ignorata (200); importo o valuta diversi = pagamento non riconciliabile (409, mai 2xx)
  for (const [o, atteso] of [[{ payment_status: 'unpaid' }, 200], [{ amount_total: 1 }, 409], [{ currency: 'eur' }, 409], [{ mode: 'subscription' }, 200], [{ metadata: { noteId: note.id } }, 200]]) {
    const r = await post('/api/notes/webhook', evt('checkout.session.completed', sess({ metadata: m, ...o })), NOTE_WH)
    assert.equal(r.status, atteso, JSON.stringify(o))
  }
  assert.equal(await bought(), 0)
  await prisma.note.update({ where: { id: note.id }, data: { status: 'PENDING_APPROVAL' } })
  await post('/api/notes/webhook', evt('checkout.session.completed', sess({ metadata: m })), NOTE_WH)
  assert.equal(await bought(), 0)
  await prisma.note.update({ where: { id: note.id }, data: { status: 'APPROVED' } })
})
test('webhook note: pagamento valido sblocca, duplicati e concorrenza = 1 acquisto', async () => {
  const e = evt('checkout.session.completed', sess({ metadata: { noteId: note.id, userId: student.id } }))
  const rs = await Promise.all([1, 2, 3, 4].map(() => post('/api/notes/webhook', e, NOTE_WH)))
  assert.deepEqual(rs.map(r => r.status), [200, 200, 200, 200])
  assert.equal(await bought(), 1)
  assert.equal((await prisma.purchase.findFirst({ where: { userId: student.id, noteId: note.id } })).purchaseStatus, 'ACTIVE')
})
test('webhook note: async_payment_succeeded sblocca', async () => {
  const e = evt('checkout.session.async_payment_succeeded', sess({ metadata: { noteId: note.id, userId: other.id } }))
  assert.equal((await post('/api/notes/webhook', e, NOTE_WH)).status, 200); assert.equal(await bought(other.id), 1)
})
test('webhook donazioni: firma, stato, importo, duplicati', async () => {
  const d = await prisma.donation.create({ data: { amount: 5 } })
  const m = { donationId: d.id }
  assert.equal((await post('/api/donate/webhook', evt('checkout.session.completed', sess({ amount_total: 500, metadata: m })), 'whsec_x')).status, 400)
  await post('/api/donate/webhook', evt('checkout.session.completed', sess({ amount_total: 500, payment_status: 'unpaid', metadata: m })), DON_WH)
  await post('/api/donate/webhook', evt('checkout.session.completed', sess({ amount_total: 999, metadata: m })), DON_WH)
  assert.equal((await prisma.donation.findUnique({ where: { id: d.id } })).status, 'PENDING')
  const ok = evt('checkout.session.completed', sess({ amount_total: 500, metadata: m }))
  const rs = await Promise.all([1, 2, 3].map(() => post('/api/donate/webhook', ok, DON_WH)))
  assert.deepEqual(rs.map(r => r.status), [200, 200, 200])
  assert.equal((await prisma.donation.findUnique({ where: { id: d.id } })).status, 'COMPLETED')
  assert.equal((await post('/api/donate/webhook', evt('checkout.session.completed', sess({ metadata: { donationId: 'inesistente' } })), DON_WH)).status, 200)
})
test('webhook senza segreto configurato -> 503 (fail-closed)', async () => {
  // eseguito solo se l'app di prova è avviata senza segreto: BASE_NOSECRET
  if (!process.env.BASE_NOSECRET) return
  const e = evt('checkout.session.completed', sess({ metadata: { noteId: note.id, userId: student.id } }))
  const body = JSON.stringify(e)
  const r = await fetch(process.env.BASE_NOSECRET + '/api/notes/webhook', { method: 'POST', body,
    headers: { 'stripe-signature': stripe.webhooks.generateTestHeaderString({ payload: body, secret: '' }) } })
  assert.equal(r.status, 503)
})

// ── WEB-03 ────────────────────────────────────────────────────────────────
async function login(u, password = pw, ip = 'local') {
  const H = ip === 'local' ? {} : { 'x-forwarded-for': ip }
  const c = await fetch(BASE + '/api/auth/csrf', { headers: H }); const jar = c.headers.getSetCookie().map(x => x.split(';')[0]).join('; ')
  const { csrfToken } = await c.json()
  const l = await fetch(BASE + '/api/auth/callback/credentials', { method: 'POST', redirect: 'manual',
    headers: { 'content-type': 'application/x-www-form-urlencoded', cookie: jar, ...H }, body: new URLSearchParams({ csrfToken, email: u.email, password }) })
  return [jar, ...l.headers.getSetCookie().map(x => x.split(';')[0])].join('; ')
}
const approve = async (ack, noteId, etag) => {
  const e = etag ?? (await fetch(BASE + `/api/notes/${noteId}/stream`, { headers: { cookie: ack } })).headers.get('x-file-etag')
  return api(ack, 'PATCH', `/api/admin/notes/${noteId}/moderate`, JSON.stringify({ action: 'approve', expectedEtag: e }))
}
const api = (ck, m, p, body, h = {}) => fetch(BASE + p, { method: m, headers: { cookie: ck, 'content-type': 'application/json', ...h }, body })

test('login: password errata rifiutata', async () => {
  const ck = await login(student, 'sbagliata')
  const s = await (await fetch(BASE + '/api/auth/session', { headers: { cookie: ck } })).json()
  assert.equal(s?.user, undefined)
})
test('upload: validazione prezzo/valuta/titolo, nessun uploadUrl diretto', async () => {
  const ck = await login(student)
  const mk = (o) => api(ck, 'POST', '/api/notes/upload', JSON.stringify({ title: 'x', fileName: 'a.pdf', contentType: 'application/pdf', price: 1, ...o }))
  assert.equal((await api(ck, 'POST', '/api/notes/upload', '{"title":"x","fileName":"a.pdf","contentType":"application/pdf","price":1e999}')).status, 422)
  assert.equal((await mk({ currency: 'x' })).status, 422)
  assert.equal((await mk({ price: 1001 })).status, 422)
  assert.equal((await mk({ title: 'a'.repeat(201) })).status, 422)
  assert.equal((await mk({ contentType: 'text/html' })).status, 422)
  const r = await mk({}); assert.equal(r.status, 201)
  const j = await r.json(); assert.equal('uploadUrl' in j, false); assert.ok(j.proxyUrl)
  test.up = j
})
test('proxy: auth, chiave altrui, dimensione, roundtrip, file approvato immutabile', async () => {
  const j = test.up, ck = await login(student), ck2 = await login(other)
  const put = (c, url, body) => fetch(BASE + url, { method: 'PUT', headers: c ? { cookie: c } : {}, body })
  assert.equal((await put(null, j.proxyUrl, 'x')).status, 401)
  assert.equal((await put(ck2, j.proxyUrl, PDF('altrui'))).status, 403)
  assert.equal((await put(ck, '/api/storage/proxy?key=notes/x/y.pdf', 'x')).status, 403)
  assert.equal((await put(ck, j.proxyUrl, Buffer.alloc(26 * 1024 * 1024))).status, 413)
  assert.equal((await put(ck, j.proxyUrl, PDF('originale'))).status, 200)
  const note = await prisma.note.findUnique({ where: { id: j.noteId } })
  const { GetObjectCommand, S3Client } = await import('@aws-sdk/client-s3')
  const s3 = new S3Client({ endpoint: `http://127.0.0.1:${process.env.MINIO_PORT}`, region: 'us-east-1', forcePathStyle: true,
    credentials: { accessKeyId: process.env.MINIO_ROOT_USER, secretAccessKey: process.env.MINIO_ROOT_PASSWORD } })
  const get = async () => (await (await s3.send(new GetObjectCommand({ Bucket: process.env.MINIO_BUCKET, Key: note.fileKey }))).Body.transformToString())
  assert.equal(await get(), PDF('originale'))
  // moderazione: solo admin, una sola volta
  const admin = await prisma.user.create({ data: { email: `a_${rid}@test.local`, password: await bcrypt.hash(pw, 4), role: 'ADMIN' } })
  const ack = await login(admin)
  assert.equal((await api(ck, 'PATCH', `/api/admin/notes/${note.id}/moderate`, '{"action":"approve"}')).status, 403)
  assert.equal((await approve(ack, note.id)).status, 200)
  assert.equal((await api(ack, 'PATCH', `/api/admin/notes/${note.id}/moderate`, '{"action":"reject"}')).status, 409)
  assert.equal((await put(ck, j.proxyUrl, PDF('sovrascritto'))).status, 403)
  assert.equal(await get(), PDF('originale'))
  test.ack = ack
})
test('admin purchases: chiave obbligatoria; acquisto inesistente con chiave valida -> 409', async () => {
  assert.equal((await api(test.ack, 'PATCH', '/api/admin/purchases/xyz', '{}')).status, 400)
  assert.equal((await api(test.ack, 'PATCH', '/api/admin/purchases/xyz', JSON.stringify({ expectedReceiptKey: 'payment-receipts/inesistente' }))).status, 409)
})
test('pay: tipo ricevuta non ammesso 422, ricevuta ok -> PENDING_APPROVAL, già acquistata 409', async () => {
  const buyer = await prisma.user.create({ data: { email: `b_${rid}@test.local`, password: await bcrypt.hash(pw, 4) } })
  const ck = await login(buyer)
  const form = (type, name) => { const f = new FormData(); f.set('receipt', new Blob([PNG], { type }), name); return f }
  const url = `/api/notes/${note.id}/pay`
  assert.equal((await fetch(BASE + url, { method: 'POST', headers: { cookie: ck }, body: form('text/html', 'a.html') })).status, 422)
  assert.equal((await fetch(BASE + url, { method: 'POST', headers: { cookie: ck }, body: form('image/png', 'a.png') })).status, 201)
  const p = await prisma.purchase.findFirst({ where: { userId: buyer.id, noteId: note.id } })
  assert.ok(p.receiptKey)
  assert.equal((await fetch(BASE + url, { method: 'POST', headers: { cookie: ck }, body: form('image/png', 'b.png') })).status, 409)
  assert.equal((await prisma.purchase.findUnique({ where: { id: p.id } })).receiptKey, p.receiptKey)
  assert.equal(p.purchaseStatus, 'PENDING_APPROVAL')
  // senza sblocco admin lo stream resta negato
  assert.notEqual((await fetch(BASE + `/api/notes/${note.id}/stream`, { headers: { cookie: ck } })).status, 200)
  assert.equal((await api(test.ack, 'PATCH', `/api/admin/purchases/${p.id}`, JSON.stringify({ expectedReceiptKey: p.receiptKey }))).status, 200)
  assert.equal((await fetch(BASE + url, { method: 'POST', headers: { cookie: ck }, body: form('image/png', 'c.png') })).status, 409)
})
test('donazioni checkout: rate limit e importi', async () => {
  const d = (b) => fetch(BASE + '/api/donate/checkout', { method: 'POST', body: JSON.stringify(b), headers: { 'x-forwarded-for': '9.9.9.' + rid.length + Math.random() } })
  assert.equal((await d({ amount: 0 })).status, 422)
  assert.equal((await d({ amount: 'NaN' })).status, 422)
  const ip = { 'x-forwarded-for': '7.7.7.7' }; let last
  for (let i = 0; i < 7; i++) last = await fetch(BASE + '/api/donate/checkout', { method: 'POST', body: '{"amount":0}', headers: ip })
  assert.equal(last.status, 429)
})
test('header di sicurezza presenti', async () => {
  const r = await fetch(BASE + '/'); assert.equal(r.headers.get('x-frame-options'), 'SAMEORIGIN'); assert.match(r.headers.get('content-security-policy'), /frame-ancestors/)
})

// ── Rilievi auditor (C2, A4, A5, R1, magic bytes) ─────────────────────────
test('C2: /appunti anonimo non contiene paymentInfo né email dell\'autore; GET pay solo autenticato', async () => {
  const seller = await prisma.user.create({ data: { email: `seller_${rid}@test.local`, name: 'Venditore ' + rid, paymentInfo: `IBAN-SEGRETO-${rid}` } })
  const n = await prisma.note.create({ data: { title: 'pub ' + rid, fileKey: `k/${rid}b`, price: 5, status: 'APPROVED', authorId: seller.id } })
  const html = await (await fetch(BASE + '/appunti')).text()
  assert.ok(html.includes('pub ' + rid), 'la nota è in pagina')
  assert.equal(html.includes(`IBAN-SEGRETO-${rid}`), false); assert.equal(html.includes(seller.email), false)
  assert.equal((await fetch(BASE + `/api/notes/${n.id}/pay`)).status, 401)
  const ck = await login(student)
  const r = await fetch(BASE + `/api/notes/${n.id}/pay`, { headers: { cookie: ck } })
  assert.equal(r.status, 200); assert.equal((await r.json()).paymentInfo, `IBAN-SEGRETO-${rid}`)
})
test('A4: blocco login dopo 8 tentativi errati (anche con password corretta)', async () => {
  const u = await prisma.user.create({ data: { email: `rl_${rid}@test.local`, password: await bcrypt.hash(pw, 4) } })
  for (let i = 0; i < 8; i++) await login(u, 'sbagliata' + i, '20.9.9.9')   // IP esplicito: 'local' (nessun XFF) = IP non fidato, solo tetto per email
  const s = await (await fetch(BASE + '/api/auth/session', { headers: { cookie: await login(u, pw, '20.9.9.9') } })).json()
  assert.equal(s?.user, undefined)
})
test('A5: acquisto inserito senza purchaseStatus (codice vecchio) NON è ACTIVE', async () => {
  const u = await prisma.user.create({ data: { email: `old_${rid}@test.local` } })
  await prisma.$executeRaw`INSERT INTO "Purchase" (id,"userId","noteId","stripeId","amountPaid",currency) VALUES (${'old' + rid}, ${u.id}, ${note.id}, ${'old_' + rid}, 10, 'CHF')`
  const p = await prisma.purchase.findUnique({ where: { id: 'old' + rid } })
  assert.equal(p.purchaseStatus, 'PENDING_RECEIPT')
})
test('R1: file modificato dopo approvazione -> stream 409; contenuto non PDF -> 415', async () => {
  const ck = await login(student)
  const r = await api(ck, 'POST', '/api/notes/upload', JSON.stringify({ title: 'etag', fileName: 'a.pdf', contentType: 'application/pdf', price: 0 }))
  const j = await r.json()
  assert.equal((await fetch(BASE + j.proxyUrl, { method: 'PUT', headers: { cookie: ck }, body: '<html>non pdf</html>' })).status, 415)
  assert.equal((await fetch(BASE + j.proxyUrl, { method: 'PUT', headers: { cookie: ck }, body: PDF('buono') })).status, 200)
  const adm = await prisma.user.findFirst({ where: { role: 'ADMIN', email: { startsWith: 'a_' + rid } } })
  const ack = await login(adm)
  assert.equal((await approve(ack, j.noteId)).status, 200)
  const view = () => fetch(BASE + `/api/notes/${j.noteId}/stream`, { headers: { cookie: ack } })
  assert.equal((await view()).status, 200)
  const { PutObjectCommand, S3Client } = await import('@aws-sdk/client-s3')
  const n = await prisma.note.findUnique({ where: { id: j.noteId } })
  await new S3Client({ endpoint: `http://127.0.0.1:${process.env.MINIO_PORT}`, region: 'us-east-1', forcePathStyle: true,
    credentials: { accessKeyId: process.env.MINIO_ROOT_USER, secretAccessKey: process.env.MINIO_ROOT_PASSWORD } })
    .send(new PutObjectCommand({ Bucket: process.env.MINIO_BUCKET, Key: n.fileKey, Body: PDF('manomesso') }))
  assert.equal((await view()).status, 409)
})

// ── Review 2: B1, B6, B7, L1, M13 ─────────────────────────────────────────
const mkAdmin = async (tag) => prisma.user.create({ data: { email: `${tag}_${rid}@test.local`, password: await bcrypt.hash(pw, 4), role: 'ADMIN' } })
const upload = async (ck, body, price = 0) => {
  const j = await (await api(ck, 'POST', '/api/notes/upload', JSON.stringify({ title: 't' + Math.random(), fileName: 'a.pdf', contentType: 'application/pdf', price }))).json()
  const r = await fetch(BASE + j.proxyUrl, { method: 'PUT', headers: { cookie: ck }, body }); return { ...j, put: r.status }
}
test('B1: /api/health legge DB e storage reali', async () => {
  const r = await fetch(BASE + '/api/health'); assert.equal(r.status, 200)
  assert.deepEqual(await r.json(), { ok: true, db: true, storage: true })
})
test('B6: lockout per ip+email: l\'attaccante non blocca la vittima da un altro IP', async () => {
  const v = await prisma.user.create({ data: { email: `vit_${rid}@test.local`, password: await bcrypt.hash(pw, 4) } })
  for (let i = 0; i < 9; i++) await login(v, 'sbagliata' + i, '66.6.6.6')
  const bad = await (await fetch(BASE + '/api/auth/session', { headers: { cookie: await login(v, pw, '66.6.6.6') } })).json()
  assert.equal(bad?.user, undefined, 'IP attaccante bloccato anche con password giusta')
  const ok = await (await fetch(BASE + '/api/auth/session', { headers: { cookie: await login(v, pw, '77.7.7.7') } })).json()
  assert.equal(ok?.user?.id, v.id, 'la vittima entra da un altro IP')
})
test('B6: revoca ruolo admin invalida i privilegi entro ROLE_REFRESH_SECONDS', async () => {
  const a = await mkAdmin('rev'); const ck = await login(a)
  assert.equal((await fetch(BASE + '/api/admin/storage', { headers: { cookie: ck } })).status, 200)
  await prisma.user.update({ where: { id: a.id }, data: { role: 'STUDENT' } })
  await new Promise(r => setTimeout(r, 2200))
  assert.equal((await fetch(BASE + '/api/admin/storage', { headers: { cookie: ck } })).status, 403, 'ruolo revocato')
  // utente rimosso -> sessione nulla: NON testato (richiederebbe una DELETE, vietata dalle regole di sessione); il callback jwt restituisce null
})
test('B7: approvazione legata al file visionato (ETag)', async () => {
  const ck = await login(student), a = await mkAdmin('b7'), ack = await login(a)
  const j = await upload(ck, PDF('A')); assert.equal(j.put, 200)
  assert.equal((await api(ack, 'PATCH', `/api/admin/notes/${j.noteId}/moderate`, '{"action":"approve"}')).status, 422, 'senza visione')
  const seen = (await fetch(BASE + `/api/notes/${j.noteId}/stream`, { headers: { cookie: ack } })).headers.get('x-file-etag'); assert.ok(seen)
  // oggetti immutabili (PUT condizionale If-None-Match): l'autore NON può più sostituire il file dopo la visione
  assert.notEqual((await fetch(BASE + j.proxyUrl, { method: 'PUT', headers: { cookie: ck }, body: PDF('B-sostituito') })).status, 200)
  assert.equal((await approve(ack, j.noteId, '"000000"')).status, 409, 'ETag diverso da quello visionato')
  assert.equal((await approve(ack, j.noteId, seen)).status, 200, 'file visionato = file approvato')
  assert.equal((await approve(ack, j.noteId)).status, 409, 'seconda moderazione rifiutata (transizione atomica)')
})
test('M13a: nota approvata senza ETag (legacy) -> fissato al primo accesso, poi protetta', async () => {
  const ck = await login(student), a = await mkAdmin('m13'), ack = await login(a)
  const j = await upload(ck, PDF('legacy'))
  await prisma.note.update({ where: { id: j.noteId }, data: { status: 'APPROVED', fileEtag: null } })
  assert.equal((await fetch(BASE + `/api/notes/${j.noteId}/stream`, { headers: { cookie: ack } })).status, 200)
  assert.ok((await prisma.note.findUnique({ where: { id: j.noteId } })).fileEtag)
})
test('L1: PDF senza %%EOF e WEBP senza RIFF rifiutati; ricevuta con contenuto falso 415', async () => {
  const ck = await login(student)
  assert.equal((await upload(ck, '%PDF-1.4\n<script>alert(1)</script>')).put, 415)
  // il viewer apre solo PDF: l'upload di una nota WEBP è rifiutato già alla creazione (nessuna nota, nessun proxyUrl)
  assert.equal((await api(ck, 'POST', '/api/notes/upload', JSON.stringify({ title: 'w', fileName: 'a.webp', contentType: 'image/webp', price: 0 }))).status, 422)
  const f = new FormData(); f.set('receipt', new Blob(['<html>'], { type: 'application/pdf' }), 'r.pdf')
  const buyer = await prisma.user.create({ data: { email: `rc_${rid}@test.local`, password: await bcrypt.hash(pw, 4) } })
  assert.equal((await fetch(BASE + `/api/notes/${note.id}/pay`, { method: 'POST', headers: { cookie: await login(buyer) }, body: f })).status, 415)
})

test('N1/N3: raffica concorrente con IP ruotati non chiude fuori la vittima dal suo IP abituale', async () => {
  const v = await prisma.user.create({ data: { email: `dos_${rid}@test.local`, password: await bcrypt.hash(pw, 4) } })
  const who = async (ck) => (await (await fetch(BASE + '/api/auth/session', { headers: { cookie: ck } })).json())?.user
  assert.ok(await who(await login(v, pw, '10.1.1.1')), 'primo accesso dall\'IP abituale')
  await Promise.all(Array.from({ length: 100 }, (_, i) => login(v, 'x' + i, `10.2.${i % 200}.${i}`)))   // 100 errori concorrenti da IP diversi
  assert.ok(await who(await login(v, pw, '10.1.1.1')), 'la vittima entra ancora dal suo IP abituale')
  assert.ok(!(await who(await login(v, pw, '10.3.3.3'))), 'da un IP nuovo il tetto per email resta (brute force distribuito)')
})

test('R4-1: IP non fidato (nessun XFF/loopback): utenti diversi non si bloccano a vicenda con il tetto per IP', async () => {
  const mk = async (n) => prisma.user.create({ data: { email: `lo${n}_${rid}@test.local`, password: await bcrypt.hash(pw, 4) } })
  const [a, b] = [await mk('a'), await mk('b')]
  const who = async (ck) => (await (await fetch(BASE + '/api/auth/session', { headers: { cookie: ck } })).json())?.user
  await Promise.all(Array.from({ length: 60 }, (_, i) => login({ email: `inventata${i}_${rid}@test.local` }, 'x')))   // 60 errori su email diverse, senza XFF
  assert.ok(await who(await login(a)), 'utente a entra')
  assert.ok(await who(await login(b)), 'utente b entra')
})
test('R4-3: IPv6 nello stesso /64 condivide il tetto ip+email', async () => {
  const u = await prisma.user.create({ data: { email: `v6_${rid}@test.local`, password: await bcrypt.hash(pw, 4) } })
  for (let i = 0; i < 12; i++) await login(u, 'x' + i, `2001:db8:77:${rid.length}:${i}::${i + 1}`)
  const s = await (await fetch(BASE + '/api/auth/session', { headers: { cookie: await login(u, pw, `2001:db8:77:${rid.length}:ff::1`) } })).json()
  assert.equal(s?.user, undefined)
})

test('R5-1: dietro NAT 205 errori di altri dallo stesso IP non chiudono fuori l\'utente noto (e2e)', async () => {
  const known = await prisma.user.create({ data: { email: `nat_${rid}@test.local`, password: await bcrypt.hash(pw, 4) } })
  const who = async (ck) => (await (await fetch(BASE + '/api/auth/session', { headers: { cookie: ck } })).json())?.user
  const ip = '30.7.7.7'
  assert.ok(await who(await login(known, pw, ip)), 'primo accesso: coppia IP+email nota')
  await Promise.all(Array.from({ length: 205 }, (_, i) => login({ email: `natx${i}_${rid}@test.local` }, 'x', ip)))
  assert.ok(await who(await login(known, pw, ip)), 'utente noto entra ancora dopo 205 errori di altri dallo stesso IP')
})

test('R6-3: email > 254 o password > 1024 rifiutate senza sessione e senza errori; login valido dopo di esse ok', async () => {
  const u = await prisma.user.create({ data: { email: `len_${rid}@test.local`, password: await bcrypt.hash(pw, 4) } })
  const who = async (ck) => (await (await fetch(BASE + '/api/auth/session', { headers: { cookie: ck } })).json())?.user
  assert.ok(!(await who(await login({ email: 'a'.repeat(300) + '@t.local' }, pw, '31.1.1.1'))), 'email lunga')
  assert.ok(!(await who(await login(u, 'p'.repeat(2000), '31.1.1.1'))), 'password lunga')
  assert.ok(await who(await login(u, pw, '31.1.1.1')), 'login valido dopo input enormi')
})

test('R7-5: email o password con byte NUL/caratteri di controllo rifiutate senza sessione; login valido dopo ok', async () => {
  const u = await prisma.user.create({ data: { email: `nul_${rid}@test.local`, password: await bcrypt.hash(pw, 4) } })
  const who = async (ck) => (await (await fetch(BASE + '/api/auth/session', { headers: { cookie: ck } })).json())?.user
  assert.ok(!(await who(await login({ email: 'nul\u0000x_' + rid + '@test.local' }, pw, '32.1.1.1'))), 'NUL nell\'email')
  assert.ok(!(await who(await login({ email: 'tab\tx_' + rid + '@test.local' }, pw, '32.1.1.1'))), 'tab nell\'email')
  assert.ok(!(await who(await login(u, 'pw\u0000' + pw, '32.1.1.1'))), 'NUL nella password')
  assert.ok(await who(await login(u, pw, '32.1.1.1')), 'login valido dopo')
})

test('R13 admin download: stream same-origin autenticato (attachment, octet-stream, nosniff, no-store), nessun URL S3; presign dismesso', async () => {
  const dl = (ck, key) => fetch(BASE + '/api/admin/storage/download?key=' + encodeURIComponent(key), { headers: ck ? { cookie: ck } : {} })
  const adm = await mkAdmin('dl'); const ack = await login(adm, pw, '41.1.1.1'); const sck = await login(student, pw, '41.1.1.2')
  const body = PDF('contenuto-admin-download-' + rid)
  const up = await upload(sck, body); assert.equal(up.put, 200, 'premessa: upload riuscito')
  const key = (await prisma.note.findUnique({ where: { id: up.noteId } })).fileKey
  // autorizzazioni
  assert.equal((await dl(null, key)).status, 401, 'anonimo'); assert.equal((await dl(sck, key)).status, 403, 'studente')
  // contenuto e header
  const r = await dl(ack, key); assert.equal(r.status, 200)
  assert.equal(r.headers.get('content-type'), 'application/octet-stream'); assert.match(r.headers.get('content-disposition') ?? '', /^attachment;/)
  assert.equal(r.headers.get('x-content-type-options'), 'nosniff'); assert.match(r.headers.get('cache-control') ?? '', /no-store/)
  assert.equal(await r.text(), body, 'contenuto identico all\'originale')
  // chiavi non valide o inesistenti: nessuna lettura, errori generici
  for (const bad of ['', '../x', 'notes/../../x', '/notes/x', 'notes/\u0000x', 'a'.repeat(600), 'notes/a\nb'])
    assert.equal((await dl(ack, bad)).status, 400, JSON.stringify(bad).slice(0, 30))
  const miss = await dl(ack, 'notes/inesistente-' + rid + '.pdf'); assert.equal(miss.status, 404); assert.ok(!/amz|127\.0\.0\.1|minio|s3/i.test(await miss.text()), 'nessun dettaglio storage')
  // presign non emette più URL (S3 non deve uscire dal server): 410 per l'admin, 401/403 come prima per gli altri
  const p = await fetch(BASE + '/api/admin/storage/presign?key=' + encodeURIComponent(key), { headers: { cookie: ack } })
  const pt = await p.text(); assert.equal(p.status, 410); assert.ok(!/https?:|X-Amz|127\.0\.0\.1/i.test(pt) && !('url' in (JSON.parse(pt))), pt)
})

test('P2P end-to-end: PDF a pagamento caricato+approvato, ricevuta, sblocco admin, stream del compratore identico', async () => {
  const author = await login(student), a = await mkAdmin('p2p'), ack = await login(a)
  const buyer = await prisma.user.create({ data: { email: `e2e_${rid}@test.local`, password: await bcrypt.hash(pw, 4) } }), bck = await login(buyer)
  const body = PDF('e2e-' + rid)
  const j = await upload(author, body, 5); assert.equal(j.put, 200)
  assert.equal((await approve(ack, j.noteId)).status, 200, 'admin vede e approva il file')
  const stream = () => fetch(BASE + `/api/notes/${j.noteId}/stream`, { headers: { cookie: bck } })
  assert.notEqual((await stream()).status, 200, 'prima del pagamento lo stream è negato')
  const f = new FormData(); f.set('receipt', new Blob([PNG], { type: 'image/png' }), 'r.png')
  assert.equal((await fetch(BASE + `/api/notes/${j.noteId}/pay`, { method: 'POST', headers: { cookie: bck }, body: f })).status, 201)
  const p = await prisma.purchase.findFirst({ where: { userId: buyer.id, noteId: j.noteId } })
  assert.equal(p.purchaseStatus, 'PENDING_APPROVAL'); assert.ok(p.receiptKey)
  assert.notEqual((await stream()).status, 200, 'con ricevuta ma senza sblocco admin lo stream resta negato')
  assert.equal((await api(ack, 'PATCH', `/api/admin/purchases/${p.id}`, JSON.stringify({ expectedReceiptKey: p.receiptKey }))).status, 200)
  assert.equal((await prisma.purchase.findUnique({ where: { id: p.id } })).purchaseStatus, 'ACTIVE')
  const s = await stream(); assert.equal(s.status, 200)
  assert.match(s.headers.get('content-type'), /application\/pdf/)
  assert.equal(await s.text(), body, 'il compratore riceve esattamente il file approvato')
})

test('quota upload (server con limiti di default): 5 in attesa, concorrenza senza superare il tetto, 429', async () => {
  const B = process.env.BASE_NOSECRET
  const mk = async (tag) => login(await prisma.user.create({ data: { email: `${tag}_${rid}@test.local`, password: await bcrypt.hash(pw, 4) } }))
  const up = (ck) => fetch(B + '/api/notes/upload', { method: 'POST', headers: { cookie: ck, 'content-type': 'application/json' }, body: JSON.stringify({ title: 'q' + Math.random(), fileName: 'a.pdf', contentType: 'application/pdf', price: 0 }) })
  const seq = await mk('quota1'); const sr = []
  for (let i = 0; i < 6; i++) sr.push((await up(seq)).status)
  assert.deepEqual(sr, [201, 201, 201, 201, 201, 429])
  const par = await mk('quota2'); const pr = await Promise.all(Array.from({ length: 12 }, () => up(par)))
  assert.equal(pr.filter(r => r.status === 201).length, 5, 'advisory lock: mai oltre il tetto')
  assert.equal(pr.filter(r => r.status === 429).length, 7)
})

test('pay: invii concorrenti dello stesso compratore sulla stessa nota = una sola ricevuta accettata (advisory lock, nessuna ricevuta orfana)', async () => {
  const author = await login(student), a = await mkAdmin('payrace'), ack = await login(a)
  const buyer = await prisma.user.create({ data: { email: `race_${rid}@test.local`, password: await bcrypt.hash(pw, 4) } }), bck = await login(buyer)
  const j = await upload(author, PDF('race-' + rid), 5); assert.equal(j.put, 200)
  assert.equal((await approve(ack, j.noteId)).status, 200)
  const send = () => { const f = new FormData(); f.set('receipt', new Blob([PNG], { type: 'image/png' }), 'r.png'); return fetch(BASE + `/api/notes/${j.noteId}/pay`, { method: 'POST', headers: { cookie: bck }, body: f }) }
  const rs = await Promise.all(Array.from({ length: 5 }, send))
  const st = rs.map(r => r.status).sort()
  assert.equal(st.filter(s => s === 201).length, 1, JSON.stringify(st))
  assert.ok(st.every(s => s === 201 || s === 409 || s === 429), JSON.stringify(st))
  assert.equal(await prisma.purchase.count({ where: { userId: buyer.id, noteId: j.noteId } }), 1)
})
