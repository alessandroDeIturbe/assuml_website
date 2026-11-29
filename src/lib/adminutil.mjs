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
