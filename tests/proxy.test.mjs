import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'

// upstream finto che restituisce gli header ricevuti; proxy reale in processo figlio, porte effimere, STATE_DIR temporanea (lasciata in os.tmpdir)
const start = async (env = {}) => {
  const hits = { n: 0 }
  const up = http.createServer((q, r) => { hits.n++; q.resume(); q.on('end', () => r.end(JSON.stringify({ url: q.url, h: q.headers }))) }); await new Promise(r => up.listen(0, '127.0.0.1', r))
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'proxytest-')); fs.writeFileSync(`${dir}/ports.json`, JSON.stringify({ blue: up.address().port })); fs.writeFileSync(`${dir}/active`, 'blue')
  const pp = 40000 + Math.floor(Math.random() * 20000)
  const ch = spawn('node', [new URL('../deploy/proxy.mjs', import.meta.url).pathname], { env: { ...process.env, STATE_DIR: dir, PROXY_PORT: String(pp), TRUST_CF: '0', ...env } })
  await new Promise(r => ch.stdout.once('data', r))
  return { pp, hits, stop: () => { ch.kill(); up.close() } }
}
const get = (pp, p, headers = {}) => new Promise((ok, ko) => http.get({ host: '127.0.0.1', port: pp, path: p, headers }, r => { let b = ''; r.on('data', d => b += d); r.on('end', () => ok({ status: r.statusCode, body: b })) }).on('error', ko))

test('x-forwarded-for forgiato sovrascritto con il peer; cf-connecting-ip rimosso se non fidato', async () => {
  const p = await start(); try {
    const r = await get(p.pp, '/x', { 'x-forwarded-for': '6.6.6.6', 'cf-connecting-ip': '7.7.7.7', 'x-real-ip': '8.8.8.8', forwarded: 'for=9.9.9.9' })
    const h = JSON.parse(r.body).h
    assert.equal(h['x-forwarded-for'], '127.0.0.1'); assert.equal(h['cf-connecting-ip'], undefined); assert.equal(h['x-real-ip'], undefined); assert.equal(h.forwarded, undefined)
  } finally { p.stop() }
})
test('TRUST_CF=1: cf-connecting-ip passa, x-forwarded-for resta sovrascritto', async () => {
  const p = await start({ TRUST_CF: '1' }); try {
    const h = JSON.parse((await get(p.pp, '/x', { 'x-forwarded-for': '6.6.6.6', 'cf-connecting-ip': '7.7.7.7' })).body).h
    assert.equal(h['cf-connecting-ip'], '7.7.7.7'); assert.equal(h['x-forwarded-for'], '127.0.0.1')
  } finally { p.stop() }
})
test('/api/health bloccato (varianti), altre rotte passano', async () => {
  const p = await start(); try {
    for (const u of ['/api/health', '/api/health/', '/API/Health', '/api/health?x=1', '/api/%68ealth', '/api/health//', '/api/../api/health', '/./api/health', '/api/./health', '/%2e%2e/api/health', '/_next/../api/health', '/api/%2e/health', '/api/health/../health', '/api%2F..%2Fapi/health', '/x/%2e%2e/api/%2e/%48ealth']) assert.equal((await get(p.pp, u)).status, 404, u)
    assert.equal((await get(p.pp, '/api/healthz')).status, 200); assert.equal((await get(p.pp, '/accedi')).status, 200)
  } finally { p.stop() }
})

test('R4-3: il path inoltrato all\'upstream è quello normalizzato; TRUST_CF mancante o non valido = proxy non parte', async () => {
  const p = await start(); try {
    assert.equal(JSON.parse((await get(p.pp, '/a/b/../c?q=1')).body).url, '/a/c?q=1')
  } finally { p.stop() }
  for (const v of [undefined, '', 'yes', '2']) {
    const env = { ...process.env, STATE_DIR: os.tmpdir(), PROXY_PORT: '1' }; delete env.TRUST_CF; if (v !== undefined) env.TRUST_CF = v
    const r = (await import('node:child_process')).spawnSync('node', [new URL('../deploy/proxy.mjs', import.meta.url).pathname], { env, encoding: 'utf8', timeout: 5000 })
    assert.equal(r.status, 2, `TRUST_CF=${v}`)
  }
})

test('R5-3: //accedi non diventa host (path inoltrato invariato); percorso con % invalido = nessun crash, //api/health bloccato', async () => {
  const p = await start(); try {
    assert.equal(JSON.parse((await get(p.pp, '//accedi')).body).url, '//accedi')
    assert.equal(JSON.parse((await get(p.pp, '//x/accedi')).body).url, '//x/accedi')
    assert.equal((await get(p.pp, '//api/health')).status, 200)             // path '//api/health' != '/api/health': Next lo risponde con 308, nessun JSON di health dal proxy
    assert.doesNotMatch((await get(p.pp, '//api/health')).body, /"ok":/)
    assert.equal((await get(p.pp, '/a%')).status, 200)                       // forma grezza inoltrata, nessuna eccezione nel proxy
    assert.equal((await get(p.pp, '/api/health%')).status, 200)              // non è health (path diverso)
    assert.equal((await get(p.pp, '/ok')).status, 200)
  } finally { p.stop() }
})

const post = (pp, path, { body, chunks, headers = {} }) => new Promise((ok) => {
  const r = http.request({ host: '127.0.0.1', port: pp, path, method: 'POST', headers }, (res) => { let b = ''; res.on('data', d => b += d); res.on('end', () => ok({ status: res.statusCode, body: b })) })
  r.on('error', () => ok({ status: 'reset' }))
  if (chunks) { let i = 0; const t = setInterval(() => { if (i++ >= chunks) { clearInterval(t); r.end() } else r.write(Buffer.alloc(16 * 1024, 97)) }, 1) } else r.end(body)
})
test('R6-3: /api/auth/* corpo > 64 KB = 413 (Content-Length e chunked), upstream non raggiunto o abbattuto; richieste valide passano', async () => {
  const p = await start(); try {
    const A = '/api/auth/callback/credentials'
    let r = await post(p.pp, A, { body: 'x'.repeat(100_000), headers: { 'content-length': '100000' } }); assert.equal(r.status, 413); assert.equal(p.hits.n, 0, 'upstream non raggiunto (Content-Length)')
    r = await post(p.pp, A, { chunks: 20, headers: { 'transfer-encoding': 'chunked' } }); assert.ok(r.status === 413 || r.status === 'reset', `chunked ${r.status}`)   // 320 KB in chunk da 16 KB
    r = await post(p.pp, A, { chunks: 2, headers: { 'transfer-encoding': 'chunked' } }); assert.equal(r.status, 200, 'chunked piccolo (32 KB) passa')
    r = await post(p.pp, A, { body: 'email=a%40t.local&password=x', headers: { 'content-length': String(Buffer.byteLength('email=a%40t.local&password=x')), 'content-type': 'application/x-www-form-urlencoded' } }); assert.equal(r.status, 200, 'login valido passa')
    r = await post(p.pp, A, { body: 'x'.repeat(65_536), headers: { 'content-length': '65536' } }); assert.equal(r.status, 200, 'esattamente 64 KB passa')
    r = await post(p.pp, '/api/auth/session', { body: 'x'.repeat(65_537), headers: { 'content-length': '65537' } }); assert.equal(r.status, 413)
    r = await post(p.pp, '/api/storage/proxy?key=k', { body: 'x'.repeat(1_000_000), headers: { 'content-length': '1000000' } }); assert.equal(r.status, 200, 'upload 1 MB su /api/storage/proxy passa')
    r = await post(p.pp, '/api/admin/images', { body: 'x'.repeat(2_000_000), headers: { 'content-length': '2000000' } }); assert.equal(r.status, 200, 'foto 2 MB su /api/admin/images passa')
    r = await post(p.pp, '/api/storage/proxy?key=k', { headers: { 'content-length': String(26 * 1024 * 1024 + 1) } }); assert.ok(r.status === 413 || r.status === 'reset', 'oltre 26 MB rifiutato')
    r = await get(p.pp, A.replace('callback/credentials', 'providers')); assert.equal(r.status, 200, 'GET invariato')
  } finally { p.stop() }
})

test('R7-1: limiti PER ROTTA (webhook/donazioni 256 KB, JSON generico 1 MB, ricevuta 11 MB, upload 26 MB); regressione 28 MB su rotte pubbliche', async () => {
  const p = await start(); try {
    const cl = (n) => ({ 'content-length': String(n) })
    const big = (path, n) => post(p.pp, path, { body: Buffer.alloc(n, 97), headers: cl(n) })
    const KB = 1024, MB = 1024 * KB
    for (const [path, ok, over] of [['/api/notes/webhook', 256 * KB, 256 * KB + 1], ['/api/donate/webhook', 256 * KB, 256 * KB + 1], ['/api/donate/checkout', 256 * KB, 256 * KB + 1],
                                    ['/api/notes/upload', 1 * MB, 1 * MB + 1], ['/api/user/payment-info', 1 * MB, 1 * MB + 1], ['/api/admin/projects/home', 1 * MB, 1 * MB + 1], ['/api/notes/abc123/pay', 11 * MB, 11 * MB + 1], ['/api/shop/orders/abc123/receipt', 11 * MB, 11 * MB + 1], ['/api/shop/orders', 1 * MB, 1 * MB + 1],
                                    ['/api/storage/proxy?key=k', 26 * MB, 26 * MB + 1]]) {
      assert.equal((await big(path, ok)).status, 200, `${path}: ${ok} byte passano`)
      const r = await post(p.pp, path, { headers: cl(over) }); assert.ok(r.status === 413 || r.status === 'reset', `${path}: ${over} byte rifiutati (${r.status})`)
    }
    const h = p.hits.n
    for (const path of ['/api/notes/webhook', '/api/donate/webhook', '/api/donate/checkout']) { const r = await post(p.pp, path, { headers: cl(28 * MB) }); assert.ok(r.status === 413 || r.status === 'reset', `${path} 28 MB`) }
    assert.equal(p.hits.n, h, 'nessuna delle richieste da 28 MB ha raggiunto l\'upstream')
    const r = await post(p.pp, '/api/donate/webhook', { chunks: 40, headers: { 'transfer-encoding': 'chunked' } })   // 640 KB chunked
    assert.ok(r.status === 413 || r.status === 'reset', `chunked 640 KB su webhook: ${r.status}`)
    assert.equal((await post(p.pp, '/api/notes/webhook', { body: '{}', headers: cl(2) })).status, 200, 'webhook piccolo passa')
    assert.equal((await post(p.pp, '/api/donate/checkout/', { headers: cl(256 * KB + 1) })).status === 200, false, 'slash finale non evita il limite')
    assert.equal((await post(p.pp, '/API/Donate/Webhook', { headers: cl(256 * KB + 1) })).status === 200, false, 'maiuscole non evitano il limite')
  } finally { p.stop() }
})
