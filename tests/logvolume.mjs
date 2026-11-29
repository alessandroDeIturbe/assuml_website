// Volume di log dei login errati (R7-2 QA): N login errati concorrenti + email con NUL (R7-5). Uso: BASE_URL=... LOG=<file log dello slot> [N=2000] node tests/logvolume.mjs
// Esce 1 se il log cresce oltre MAX_KB (default 64 KB), contiene stack ("    at ") o l'errore Postgres 22021 (byte NUL).
import fs from 'node:fs'
const BASE = process.env.BASE_URL, LOG = process.env.LOG, N = Number(process.env.N ?? 2000), MAX = Number(process.env.MAX_KB ?? 64) * 1024
const size = () => fs.statSync(LOG).size
const c = await fetch(BASE + '/api/auth/csrf'); const jar = c.headers.getSetCookie().map(x => x.split(';')[0]).join('; '); const { csrfToken } = await c.json()
const bad = (email) => fetch(BASE + '/api/auth/callback/credentials', { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded', cookie: jar, 'x-forwarded-for': '40.1.1.' + (Math.random() * 250 | 0) }, body: new URLSearchParams({ csrfToken, email, password: 'sbagliata' }) })
const before = size(); let done = 0
await Promise.all(Array.from({ length: 50 }, async (_, w) => { for (let i = w; i < N; i += 50) { await bad(`ghost${i}@t.local`); done++ } }))
await bad('nul\u0000byte@t.local'); await bad('a'.repeat(300) + '@t.local')
await new Promise(r => setTimeout(r, 500))
const grown = size() - before, text = fs.readFileSync(LOG, 'utf8').slice(before)
const stacks = (text.match(/^\s+at\s/gm) ?? []).length, pg = /22021|invalid byte sequence/.test(text)
console.log(`login errati: ${done}; log cresciuto: ${grown} byte (${(grown / done).toFixed(1)} byte/login); righe stack: ${stacks}; errore Postgres NUL: ${pg}`)
if (grown > MAX || stacks || pg) { console.log(`KO: limite ${MAX} byte`); process.exit(1) }
console.log('OK')
