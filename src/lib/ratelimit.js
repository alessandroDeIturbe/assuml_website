// Limitatore tentativi di login. ponytail: contatori in memoria per processo/slot (si azzerano al riavvio, non condivisi tra blue/green); Cloudflare rate limiting o tabella Postgres per un limite globale.
// reserve-then-check: il tentativo è PRENOTATO in modo sincrono (nessun await tra controllo e incremento), quindi le raffiche concorrenti non lo aggirano; si annulla solo se la password è corretta.
// Le richieste RESPINTE non creano chiavi né allungano le liste (memoria limitata: ogni lista ha al massimo la sua soglia; tetto globale MAX_KEYS con evizione delle chiavi più vecchie, mai un clear() totale).
// Soglie ogni 15 min: ip+email 8, email 40, ip 200. Una coppia (IP,email) che ha già avuto successo (24h) NON è soggetta ai tetti per email e per IP (solo ip+email 8):
// dietro un NAT un anonimo con 200 richieste non chiude fuori gli utenti già noti da quell'IP. Compromesso insoluto: gli utenti NUOVI su quell'IP restano bloccati fino a 15 min.
// IP non fidato (loopback/'local': nessun proxy che dichiari l'IP del client, es. TRUST_CF=0): niente tetti per IP né IP "noto" (sarebbero condivisi da tutti): resta solo il tetto per email.
// ponytail: con IP non fidato un anonimo può bloccare per 15 min il login a password di una email (40 errori): compromesso ACCETTATO (nessun modo di distinguere i client senza IP; admin su Google).
// Evizione per FREQUENZA (non solo per età): sotto pressione di memoria si evincono per prime le chiavi con pochi tentativi rispetto alla soglia (le email inventate hanno 1 tentativo), poi 10%, 25%, 50%, 75%, 99% e solo infine i blocchi:
// una vittima a 39/40 o a 7/8 non è evincibile da richieste inventate. Costo per evincerla: riempire la memoria con chiavi più 'pesanti' di lei (>= ~50.000 chiavi con >= 75% della soglia = >1,5 milioni di richieste nella finestra). Tetto assoluto HARD_MAX. Dietro Cloudflare usare TRUST_CF=1.
const WIN = 15 * 60_000, KNOWN = 24 * 3600_000, MAX_KEYS = 50_000, HARD_MAX = 150_000
const CAP = { ie: 8, e: 40, i: 200 }
const fails = new Map(), known = new Map()
export const size = () => fails.size

const live = (k, now) => {
  const a = fails.get(k); if (!a) return 0
  while (a.length && now - a[0] >= WIN) a.shift()
  if (!a.length) { fails.delete(k); return 0 }
  return a.length
}
const capOf = (k) => k.startsWith('ie:') ? CAP.ie : k.startsWith('e:') ? CAP.e : CAP.i
let nextTrim = MAX_KEYS
const MAXLEN = 254                                            // email/IP oltre questa lunghezza non entrano nemmeno nel limitatore (memoria pre-auth)
const LEVELS = [0.1, 0.25, 0.5, 0.75, 0.99]        // frazione della soglia raggiunta: si evincono prima le chiavi con POCHI tentativi (tipiche delle email inventate), a parità la meno recente
const trim = (m, now) => {                                 // evizione per frequenza fino al 90%; i blocchi attivi (>=99% della soglia) vanno per ultimi; mai un clear() totale
  if (m.size <= (m === fails ? nextTrim : MAX_KEYS)) return
  // PRIMA si purgano i tentativi scaduti (una chiave con lista scaduta non è un blocco): senza questo, chiavi "pesanti" ma vecchie restavano in mappa e proteggevano se stesse (R7-2)
  for (const k of [...m.keys()]) { if (m === fails) live(k, now); else if (now - m.get(k) >= KNOWN) m.delete(k) }
  let n = m.size - Math.floor(MAX_KEYS * 0.9)
  if (n <= 0) { if (m === fails) nextTrim = Math.max(MAX_KEYS, m.size + 5000); return }
  if (m !== fails) { for (const k of m.keys()) { if (n-- <= 0) break; m.delete(k) }; return }
  for (const L of LEVELS) {
    for (const [k, v] of m) { if (n <= 0) break; if (v.length / capOf(k) < L) { m.delete(k); n-- } }
    if (n <= 0) break
  }
  for (const k of m.keys()) { if (m.size <= HARD_MAX) break; m.delete(k) }         // tetto assoluto: oltre HARD_MAX si evince il più vecchio anche se bloccato
  nextTrim = Math.max(MAX_KEYS, m.size + 5000)                                      // evita di rifare O(n) a ogni richiesta
}
const touch = (m, k, v) => { m.delete(k); m.set(k, v) }       // riscrittura = ultima in ordine di inserimento

export const isLoopback = (ip) => !ip || ip === 'local' || ip === '::1' || ip.startsWith('127.')

export function reserve(ip, email, now = Date.now()) {
  if (typeof email !== 'string' || email.length > MAXLEN || String(ip).length > 64) return null
  const trusted = !isLoopback(ip)
  const ie = `ie:${ip}|${email}`, e = `e:${email}`, i = `i:${ip}`
  const knownIp = trusted && now - (known.get(ie) ?? -Infinity) < KNOWN
  if ((trusted && live(ie, now) >= CAP.ie) || (!knownIp && (live(e, now) >= CAP.e || (trusted && live(i, now) >= CAP.i)))) return null
  const keys = trusted ? [ie, e, i] : [e]
  for (const k of keys) { const a = fails.get(k) ?? []; a.push(now); touch(fails, k, a) }
  trim(fails, now)
  return { keys, ie, trusted, now }
}

// password corretta: annulla la prenotazione e, se l'IP è fidato, lo ricorda
export function succeed(r) {
  for (const k of r.keys) { const a = fails.get(k); const n = a ? a.indexOf(r.now) : -1; if (n >= 0) a.splice(n, 1); if (a && !a.length) fails.delete(k) }
  if (r.trusted) { touch(known, r.ie, r.now); trim(known, r.now) }
}

// IPv6: la chiave è il prefisso /64 (un ISP assegna un /64 a un cliente: ruotare indirizzi al suo interno non deve aggirare i tetti)
export function normIp(ip) {
  if (!ip || !ip.includes(':')) return ip
  let [h, t, extra] = ip.split('%')[0].split('::'); if (extra !== undefined) return ip
  const parts = (x) => x ? x.split(':') : []
  let hs = parts(h), ts = parts(t), last = (t === undefined ? hs : ts).at(-1)
  if (last?.includes('.')) {                                                             // coda IPv4 puntata -> due gruppi
    const o = last.split('.').map(Number); if (o.length !== 4 || o.some(n => !(n >= 0 && n <= 255))) return ip
    const g = [((o[0] << 8) | o[1]).toString(16), ((o[2] << 8) | o[3]).toString(16)]; t === undefined ? hs.splice(-1, 1, ...g) : ts.splice(-1, 1, ...g)
  }
  if (t === undefined ? hs.length !== 8 : hs.length + ts.length > 7) return ip
  const full = t === undefined ? hs : [...hs, ...Array(8 - hs.length - ts.length).fill('0'), ...ts]
  if (!full.every(x => /^[0-9a-f]{1,4}$/i.test(x))) return ip                              // non valido: chiave testuale
  const g = full.map(x => parseInt(x, 16))
  if (g.slice(0, 7).every(x => x === 0) && g[7] <= 1) return 'local'                       // :: e ::1 in ogni forma
  if (g.slice(0, 5).every(x => x === 0) && (g[5] === 0xffff || g[5] === 0)) return `${g[6] >> 8}.${g[6] & 255}.${g[7] >> 8}.${g[7] & 255}`   // ::ffff:a.b.c.d, ::a.b.c.d (anche in esadecimale)
  return 'v6:' + g.slice(0, 4).map(x => x.toString(16)).join(':')
}

// IP del client: cf-connecting-ip (impostato da Cloudflare; il proxy locale lo rimuove se non fidato), altrimenti x-forwarded-for.
// Il proxy locale SOVRASCRIVE x-forwarded-for con l'indirizzo del peer; si usa comunque l'ULTIMO elemento (aggiunto dall'hop più vicino), mai il primo, che decide il client.
export const clientIp = (req) => normIp(req?.headers?.get('cf-connecting-ip')?.trim()
  || req?.headers?.get('x-forwarded-for')?.split(',').pop()?.trim()) || 'local'
