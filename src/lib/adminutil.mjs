// Funzioni pure dell'area admin: usate da pagine server e componenti client, testate in tests/adminutil.test.mjs

// Una coda è "in ritardo" quando l'elemento più vecchio aspetta da più di LATE_HOURS ore
export const LATE_HOURS = 48

export function ageLabel(date, now = Date.now()) {
  const ms = Math.max(0, new Date(now).getTime() - new Date(date).getTime())
  const min = Math.floor(ms / 60000)
  if (min < 1) return 'adesso'
  if (min < 60) return min === 1 ? '1 minuto fa' : `${min} minuti fa`
  const h = Math.floor(min / 60)
  if (h < 24) return h === 1 ? '1 ora fa' : `${h} ore fa`
  const d = Math.floor(h / 24)
  return d === 1 ? '1 giorno fa' : `${d} giorni fa`
}

export function isLate(date, now = Date.now(), hours = LATE_HOURS) {
  if (!date) return false
  return new Date(now).getTime() - new Date(date).getTime() > hours * 3600000
}

export function formatMoney(amount, currency = 'CHF') {
  const n = Number(amount)
  if (!Number.isFinite(n)) return '—'
  return n === 0 ? 'Gratuito' : `${currency} ${n.toFixed(2)}`
}

export function formatSize(bytes) {
  const n = Number(bytes)
  if (bytes == null || !Number.isFinite(n)) return ''
  return n < 1048576 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1048576).toFixed(1)} MB`
}

// L'ETag S3 arriva tra virgolette: se ne mostrano i primi 8 caratteri
export function shortEtag(etag) {
  return String(etag ?? '').replace(/"/g, '').slice(0, 8)
}

export function hhmm(date) {
  return new Date(date).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })
}

export function plural(n, one, many) {
  return `${n} ${n === 1 ? one : many}`
}

// Tipo della ricevuta dall'estensione della chiave (la sceglie /api/notes/[id]/pay dopo il controllo dei magic bytes)
const RECEIPT_MIME = { pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' }
export function mimeFromKey(key) {
  const name = String(key ?? '').split('/').pop()
  if (!name.includes('.')) return null
  return RECEIPT_MIME[name.split('.').pop().toLowerCase()] ?? null
}

// Ricerca lato client: vero se la query è vuota o compare in uno dei campi (senza distinguere maiuscole)
export function matches(query, ...fields) {
  const q = String(query ?? '').trim().toLowerCase()
  return !q || fields.some(f => String(f ?? '').toLowerCase().includes(q))
}

// ── Code: filtri, ordinamento, selezione (WP1) ──────────────────────────────
export const DEFAULT_FILTERS = { q: '', price: 'all', age: 'all', author: '', sort: 'oldest' }
const DAY_MS = 86400000
const toMs = (d) => new Date(d).getTime()

// Campi comuni di una riga di coda: testo cercabile, prezzo, data, autore (chiave = email)
export function pickNote(n) {
  return { text: [n.title, n.author?.name, n.author?.email], price: n.price, date: n.createdAt, authorKey: n.author?.email ?? '', authorLabel: n.author?.name || n.author?.email || '—' }
}
export function pickReceipt(p) {
  return { text: [p.note?.title, p.user?.name, p.user?.email, p.note?.author?.name, p.note?.author?.email], price: p.amountPaid, date: p.purchasedAt, authorKey: p.user?.email ?? '', authorLabel: p.user?.name || p.user?.email || '—' }
}

function sameDay(a, b) {
  const x = new Date(a), y = new Date(b)
  return x.getFullYear() === y.getFullYear() && x.getMonth() === y.getMonth() && x.getDate() === y.getDate()
}

export function passesFilters(v, f, now) {
  if (!matches(f.q, ...v.text)) return false
  const p = Number(v.price)
  if (f.price === 'free' && p !== 0) return false
  if (f.price === 'paid' && !(p > 0)) return false
  const age = now - toMs(v.date)
  if (f.age === 'today' && !sameDay(v.date, now)) return false
  if (f.age === '48h' && !(age > LATE_HOURS * 3600000)) return false
  if (f.age === '7d' && !(age > 7 * DAY_MS)) return false
  if (f.author && v.authorKey !== f.author) return false
  return true
}

// Righe che passano i filtri, nell'ordine scelto (nuovo array: l'originale non cambia)
export function filterQueue(items, f, now, pick) {
  const rows = items.filter(it => passesFilters(pick(it), f, now))
  const by = {
    oldest: (a, b) => toMs(pick(a).date) - toMs(pick(b).date),
    newest: (a, b) => toMs(pick(b).date) - toMs(pick(a).date),
    price:  (a, b) => (Number(pick(b).price) || 0) - (Number(pick(a).price) || 0) || toMs(pick(a).date) - toMs(pick(b).date),
  }[f.sort]
  return by ? rows.sort(by) : rows
}

export function authorCounts(items, pick) {
  const m = new Map()
  for (const it of items) {
    const v = pick(it)
    if (!v.authorKey) continue
    const e = m.get(v.authorKey) ?? { key: v.authorKey, label: v.authorLabel, n: 0 }
    e.n++
    m.set(v.authorKey, e)
  }
  return [...m.values()].sort((a, b) => b.n - a.n || a.label.localeCompare(b.label, 'it'))
}

// Filtri attivi oltre alla ricerca (l'ordinamento non conta)
export function activeFilterCount(f) {
  return (f.price !== 'all' ? 1 : 0) + (f.age !== 'all' ? 1 : 0) + (f.author ? 1 : 0)
}

// Selezioni rapide: id da spuntare tra le righe visibili
export function quickSelect(kind, visible, checked, now, pick, currentAuthor = '') {
  const ids = (fn) => visible.filter(fn).map(it => it.id)
  switch (kind) {
    case 'all':    return ids(() => true)
    case 'none':   return []
    case 'invert': return ids(it => !checked[it.id])
    case 'free':   return ids(it => Number(pick(it).price) === 0)
    case 'old7':   return ids(it => now - toMs(pick(it).date) > 7 * DAY_MS)
    case 'author': return currentAuthor ? ids(it => pick(it).authorKey === currentAuthor) : []
    default:       return []
  }
}

// Riepilogo di un'azione di gruppo. Esiti: ok, gone (già moderata), changed (file cambiato o assente), net (rete), error (altro)
export function groupSummary(t, action) {
  const total = t.ok + t.gone + t.changed + t.net + t.error
  const parts = [`${action === 'approve' ? 'Approvati' : 'Rifiutati'} ${t.ok} su ${total}`]
  if (t.gone) parts.push(`già moderati da un altro admin: ${t.gone} (tolti dalla coda)`)
  if (t.changed) parts.push(`file cambiato o assente: ${t.changed} (rivedi l'anteprima)`)
  if (t.net) parts.push(`errore di rete: ${t.net} (restano in coda, riprova)`)
  if (t.error) parts.push(`altri errori: ${t.error} (restano in coda)`)
  return { type: t.changed || t.net || t.error ? 'error' : 'ok', msg: `${parts.join(' · ')}.` }
}

// Legge un corpo HTTP in streaming fermandosi appena supera max byte: null se troppo grande. Corpo assente = vuoto.
export async function readCapped(stream, max) {
  if (!stream) return new Uint8Array(0)
  const reader = stream.getReader()
  const chunks = []
  let n = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    n += value.byteLength
    if (n > max) { await reader.cancel().catch(() => {}); return null }
    chunks.push(value)
  }
  const out = new Uint8Array(n)
  let o = 0
  for (const c of chunks) { out.set(c, o); o += c.byteLength }
  return out
}

// Riepilogo dello sblocco di gruppo delle ricevute. Esiti: ok, gone (409: già gestito o ricevuta sostituita, tolto dalla coda), net (rete), error (altro)
export function receiptGroupSummary(t) {
  const total = t.ok + t.gone + t.net + t.error
  const parts = [`Sbloccati ${t.ok} su ${total}`]
  if (t.gone) parts.push(`già gestiti o con ricevuta sostituita: ${t.gone} (tolti dalla coda)`)
  if (t.net) parts.push(`errore di rete: ${t.net} (restano in coda, riprova)`)
  if (t.error) parts.push(`altri errori: ${t.error} (restano in coda)`)
  return { type: t.gone || t.net || t.error ? 'error' : 'ok', msg: `${parts.join(' · ')}.` }
}
