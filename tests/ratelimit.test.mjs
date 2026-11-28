import test from 'node:test'
import assert from 'node:assert/strict'
import { reserve, succeed, clientIp, size, normIp, isLoopback } from '../src/lib/ratelimit.js'

const attempt = async (ip, email, pw, good = 'ok') => {   // replica di authorize(): prenota, poi await (bcrypt), poi esito
  const r = reserve(ip, email); if (!r) return 'LOCKED'
  await new Promise(r => setTimeout(r, 3))
  if (pw !== good) return 'BAD'
  succeed(r); return 'OK'
}
const tally = (xs) => xs.reduce((m, x) => (m[x] = (m[x] ?? 0) + 1, m), {})

test('N1: 100 tentativi CONCORRENTI dallo stesso IP: ne vengono valutati solo 8', async () => {
  const r = tally(await Promise.all(Array.from({ length: 100 }, () => attempt('1.1.1.1', 'a@t.local', 'x'))))
  assert.equal(r.BAD, 8); assert.equal(r.LOCKED, 92)
})
test('N1: 300 concorrenti con IP ruotati sulla stessa email: al massimo 40 valutati', async () => {
  const r = tally(await Promise.all(Array.from({ length: 300 }, (_, i) => attempt(`9.9.${i % 250}.${i}`, 'b@t.local', 'x'))))
  assert.ok(r.BAD <= 40, JSON.stringify(r))
})
test('N3: la vittima dal suo IP abituale entra anche con l\'email saturata da IP ruotati', async () => {
  assert.equal(await attempt('5.5.5.5', 'v@t.local', 'ok'), 'OK')            // IP noto
  await Promise.all(Array.from({ length: 100 }, (_, i) => attempt(`8.8.8.${i}`, 'v@t.local', 'x')))
  assert.equal(await attempt('5.5.5.5', 'v@t.local', 'ok'), 'OK')            // DoS inefficace dal suo IP
  assert.equal(await attempt('6.6.6.6', 'v@t.local', 'ok'), 'LOCKED')        // IP nuovo: resta limitato (brute force distribuito)
})
test('un IP noto non aggira il tetto ip+email (brute force dallo stesso IP)', async () => {
  assert.equal(await attempt('4.4.4.4', 'w@t.local', 'ok'), 'OK')
  const r = tally(await Promise.all(Array.from({ length: 50 }, () => attempt('4.4.4.4', 'w@t.local', 'x'))))
  assert.equal(r.BAD, 8)
})
test('successo annulla la prenotazione; finestra scade', () => {
  for (let i = 0; i < 20; i++) succeed(reserve('3.3.3.3', 'c@t.local'))
  const t = Date.now(); for (let i = 0; i < 8; i++) assert.ok(reserve('2.2.2.2', 'd@t.local', t))
  assert.equal(reserve('2.2.2.2', 'd@t.local', t), null)
  assert.ok(reserve('2.2.2.2', 'd@t.local', t + 15 * 60_000 + 1))
})
test('clientIp: cf-connecting-ip, altrimenti ULTIMO x-forwarded-for (mai il primo, deciso dal client)', () => {
  const rq = (h) => ({ headers: new Headers(h) })
  assert.equal(clientIp(rq({ 'cf-connecting-ip': '7.7.7.7', 'x-forwarded-for': '6.6.6.6' })), '7.7.7.7')
  assert.equal(clientIp(rq({ 'x-forwarded-for': '6.6.6.6, 127.0.0.1' })), '127.0.0.1')
  assert.equal(clientIp(rq({})), 'local')
})

test('R4-1/QA R4-1: dopo migliaia di richieste inventate un IP bloccato RESTA bloccato (nessun reset globale)', async () => {
  for (let i = 0; i < 8; i++) assert.ok(reserve('11.0.0.1', 'victim@t.local'))
  assert.equal(reserve('11.0.0.1', 'victim@t.local'), null)
  const before = size()
  for (let i = 0; i < 20000; i++) reserve('11.0.0.1', `inv${i}@t.local`)           // l'attaccante inonda con email inventate
  assert.ok(size() - before < 700, `crescita da attaccante ${size() - before}`)      // al massimo tetto per IP (200) x 3 chiavi
  for (let i = 0; i < 20000; i++) succeed(reserve(`12.${i % 250}.${i % 7}.9`, `altro${i}@t.local`) ?? { keys: [], trusted: false })   // e altri utenti accedono
  assert.equal(reserve('11.0.0.1', 'victim@t.local'), null, 'ancora bloccato')
})
test('QA R4-2: memoria limitata: 300000 richieste respinte da un IP non fanno crescere la mappa', () => {
  for (let i = 0; i < 200; i++) reserve('13.0.0.1', 'm@t.local')
  const s = size(); for (let i = 0; i < 300000; i++) reserve('13.0.0.1', `m${i}@t.local`)
  assert.ok(size() - s < 600, `crescita ${size() - s}`)
})
test('QA R4-2: tetto globale con evizione, nessun clear() totale', () => {
  for (let i = 0; i < 8; i++) reserve('14.0.0.1', 'bloccato@t.local')
  for (let i = 0; i < 120000; i++) reserve('local', `n${i}@t.local`)                // IP non fidato: solo chiavi per email
  assert.ok(size() <= 50_000, `size ${size()}`)
  assert.ok(reserve('local', 'n119999@t.local'), 'le chiavi recenti restano; nessun azzeramento totale')
})
test('R4-1 sicurezza: IP non fidato (loopback/local) = nessun tetto per IP condiviso, nessun IP "noto"', () => {
  for (let i = 0; i < 100; i++) assert.ok(reserve('127.0.0.1', `u${i}@t.local`), `richiesta ${i}`)   // utenti diversi dietro lo stesso proxy: non si bloccano a vicenda
  for (let i = 0; i < 40; i++) assert.ok(reserve('::1', 'lo@t.local'))
  assert.equal(reserve('::1', 'lo@t.local'), null)                                  // il tetto per email resta (brute force)
  succeed(reserve('local', 'k@t.local')); for (let i = 0; i < 40; i++) reserve('local', 'k@t.local')
  assert.equal(reserve('local', 'k@t.local'), null, 'un successo da IP non fidato non esenta dal tetto per email')
})
test('R4-1 NAT: 150 errori leciti dallo stesso IP pubblico su email diverse non bloccano gli altri (tetto IP 200)', () => {
  for (let i = 0; i < 150; i++) assert.ok(reserve('15.0.0.1', `s${i}@t.local`))
  assert.ok(reserve('15.0.0.1', 'nuovo@t.local'))
})
test('R4-4 IPv6: ruotare indirizzi dentro lo stesso /64 non aggira i tetti', () => {
  const rq = (a) => ({ headers: new Headers({ 'x-forwarded-for': a }) })
  assert.equal(clientIp(rq('2001:db8:1:2:aaaa::1')), clientIp(rq('2001:DB8:1:2:0:0:0:9')))
  assert.notEqual(clientIp(rq('2001:db8:1:3::1')), clientIp(rq('2001:db8:1:2::1')))
  assert.equal(clientIp(rq('::ffff:1.2.3.4')), '1.2.3.4'); assert.equal(clientIp(rq('::1')), 'local')
  let ok = 0; for (let i = 0; i < 100; i++) if (reserve(clientIp(rq(`2001:db8:9:9:${i.toString(16)}::${i}`)), 'v6@t.local')) ok++
  assert.equal(ok, 8)
})

test('R5-1 sec: dietro NAT, 205 errori di altri dallo stesso IP NON chiudono fuori l\'utente noto; i nuovi restano limitati; brute force sul noto resta 8', () => {
  succeed(reserve('9.9.9.88', 'third@t.local'))                                      // login riuscito: coppia (IP,email) nota
  for (let i = 0; i < 205; i++) reserve('9.9.9.88', `altri${i}@t.local`)               // anonimo dallo stesso IP pubblico
  assert.ok(reserve('9.9.9.88', 'third@t.local'), 'utente noto entra ancora')
  assert.equal(reserve('9.9.9.88', 'nuovo@t.local'), null, 'compromesso: un utente NUOVO su quell\'IP resta bloccato fino a 15 min')
  let ok = 0; for (let i = 0; i < 50; i++) if (reserve('9.9.9.88', 'third@t.local')) ok++
  assert.ok(ok <= 7, `brute force sul noto: ${ok}`)                                   // ip+email 8 totali (1 già usato sopra)
})
test('QA R5-1: 60.000 email inventate (IP non fidato) NON evincono un blocco attivo; regressione riproducibile', () => {
  for (let i = 0; i < 40; i++) assert.ok(reserve('local', 'victim5@t.local'), `errore ${i}`)
  assert.equal(reserve('local', 'victim5@t.local'), null, 'bloccata')
  for (let i = 0; i < 60000; i++) reserve('local', `inv5_${i}@t.local`)
  assert.equal(reserve('local', 'victim5@t.local'), null, 'ancora bloccata dopo 60.000 email inventate')
  assert.ok(size() <= 50_000 + 5_000 + 100, `memoria ${size()}`)                      // chiavi non protette limitate (LRU), blocchi attivi esclusi
})
test('QA R5-1: attaccante che SATURA molte chiavi: memoria sotto HARD_MAX (150.000), nessun crescita illimitata', () => {
  for (let i = 0; i < 4000; i++) for (let j = 0; j < 40; j++) reserve('local', `sat${i}@t.local`)   // 4.000 email saturate (160.000 richieste)
  assert.ok(size() <= 150_000, `memoria ${size()}`)
  assert.equal(reserve('local', 'sat3999@t.local'), null, 'le saturate recenti restano bloccate')
})
test('QA R5-2 normIp: forme di loopback/unspecified e IPv4-mapped esadecimale; non valido = chiave testuale', () => {
  for (const x of ['::', '::0', '0:0:0:0:0:0:0:1', '::1', '0000:0000:0000:0000:0000:0000:0000:0001', '::ffff:127.0.0.1', '::ffff:7f00:1', '::127.0.0.1', '127.0.0.2']) assert.ok(isLoopback(normIp(x)), x)
  assert.equal(normIp('::ffff:0102:0304'), '1.2.3.4'); assert.equal(normIp('::ffff:1.2.3.4'), '1.2.3.4')
  assert.equal(normIp('zz::1'), 'zz::1'); assert.equal(normIp('1::2::3'), '1::2::3'); assert.equal(normIp('::ffff:300.1.1.1'), '::ffff:300.1.1.1')
  assert.equal(normIp('2001:db8:1:2:aaaa::1'), normIp('2001:DB8:1:2:0:0:0:9')); assert.equal(normIp('64:ff9b::1.2.3.4').startsWith('v6:'), true)
})

test('QA R6-1 / sec R6-2: 39 errori + 60.000 email inventate (IP non fidato) -> al più 1 tentativo accettato sulla vittima', () => {
  for (let i = 0; i < 39; i++) assert.ok(reserve('local', 'v39@t.local'), `errore ${i}`)
  for (let i = 0; i < 60000; i++) reserve('local', `inv39_${i}@t.local`)
  let ok = 0; for (let i = 0; i < 40; i++) if (reserve('local', 'v39@t.local')) ok++
  assert.ok(ok <= 1, `accettati ${ok}`)
  assert.ok(size() <= 150_000, `memoria ${size()}`)
})
test('QA R6-1 / sec R6-2: IP fidato: 7 errori ip+email + 80.000 richieste accettate da 400 IP -> al più 1 tentativo accettato', () => {
  for (let i = 0; i < 7; i++) assert.ok(reserve('77.7.7.7', 'v7@t.local'))
  for (let i = 0; i < 80000; i++) reserve(`88.${i % 400 >> 8}.${i % 400 & 255}.1`, `inv7_${i}@t.local`)
  let ok = 0; for (let i = 0; i < 8; i++) if (reserve('77.7.7.7', 'v7@t.local')) ok++
  assert.ok(ok <= 1, `accettati ${ok}`)
  assert.ok(size() <= 150_000, `memoria ${size()}`)
})
test('QA R6-1: l\'attaccante che dà 2 tentativi a ogni email inventata non evince la vittima a 39/40 (chiavi più leggere vanno prima)', () => {
  for (let i = 0; i < 39; i++) reserve('local', 'v39b@t.local')
  for (let i = 0; i < 60000; i++) { reserve('local', `dbl${i}@t.local`); reserve('local', `dbl${i}@t.local`) }
  let ok = 0; for (let i = 0; i < 40; i++) if (reserve('local', 'v39b@t.local')) ok++
  assert.ok(ok <= 1, `accettati ${ok}`)
})
test('R6-3: email > 254 caratteri o non stringa non entrano nel limitatore (nessuna chiave, nessuna memoria trattenuta)', () => {
  const s = size()
  assert.equal(reserve('1.2.3.4', 'a'.repeat(255)), null); assert.equal(reserve('1.2.3.4', 'a'.repeat(5_000_000)), null)
  assert.equal(reserve('1.2.3.4', undefined), null); assert.equal(reserve('x'.repeat(65), 'a@t.local'), null)
  assert.equal(size(), s)
  assert.ok(reserve('1.2.3.4', 'a'.repeat(254)), '254 caratteri ammessi')
})

test('R7-2: chiavi "pesanti" ma SCADUTE non proteggono se stesse: 52.000 email a 40/40, +16 min, vittima 39/40 + 60.000 inventate -> al più 1 accettato', () => {
  const t0 = 10_000_000_000
  for (let i = 0; i < 52000; i++) for (let j = 0; j < 40; j++) reserve('local', `pes${i}@t.local`, t0 + j)   // 2,08 M richieste: 52.000 blocchi
  assert.equal(reserve('local', 'pes0@t.local', t0 + 100), null, 'blocco attivo')
  const t1 = t0 + 16 * 60_000                                                                              // blocchi SCADUTI
  assert.ok(reserve('local', 'pes0@t.local', t1), 'dopo 16 minuti il blocco è scaduto (comportamento atteso)')
  for (let i = 0; i < 39; i++) reserve('local', 'v39r7@t.local', t1 + i)
  for (let i = 0; i < 60000; i++) reserve('local', `inv7_${i}@t.local`, t1 + 100)
  let ok = 0; for (let i = 0; i < 40; i++) if (reserve('local', 'v39r7@t.local', t1 + 200 + i)) ok++
  assert.ok(ok <= 1, `accettati ${ok} (round 7: 40)`)
  assert.ok(size() <= 60_000, `memoria ${size()}: le chiavi scadute sono state purgate`)
})
