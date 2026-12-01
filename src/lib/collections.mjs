// Voci gestite dall'admin (eventi, convenzioni, guida, comitato, shop) e immagini del sito.
// Un solo schema per tipo (KINDS): lo usano le API per validare (normalize) e l'admin per costruire il modulo (toForm/toBody).
import { SLUG_RE } from './projects.mjs'

// ── Immagini: chiavi decise dal server, img/<sha256>.<ext> ──────────────────
export const IMG_KEY_RE = /^img\/[0-9a-f]{64}\.(jpg|png|webp)$/
export const IMG_NAME_RE = /^[0-9a-f]{64}\.(jpg|png|webp)$/
export const IMG_TYPES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }
export const IMG_MIME = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' }
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024
export const imageKey = (sha256, ext) => `img/${sha256}.${ext}`
export const isImageKey = (k) => typeof k === 'string' && IMG_KEY_RE.test(k)
// URL pubblico della rotta /api/img/[name]; null per qualsiasi altra stringa (mai URL arbitrari nelle pagine)
export const imageUrl = (key) => (isImageKey(key) ? `/api/img/${key.slice(4)}` : null)
// Link a Google Maps per l'indirizzo di una convenzione; null se l'indirizzo è vuoto
export const mapsUrl = (address) => {
  const s = String(address ?? '').trim()
  return s ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(s)}` : null
}
// Mappa di Google incorporata (iframe) per l'indirizzo di un evento; null se l'indirizzo è vuoto. Si carica solo al clic (MapEmbed).
// ponytail: URL di embed senza chiave (maps?q=…&output=embed), non documentato da Google; se smette di funzionare: Maps Embed API con chiave
export const mapsEmbedUrl = (address) => {
  const s = String(address ?? '').trim()
  return s ? `https://www.google.com/maps?q=${encodeURIComponent(s)}&output=embed` : null
}

// Pixel RGBA (ImageData.data): vero se almeno un pixel non è del tutto opaco. Decide PNG (trasparenza) o JPEG in ImageField.
export function hasAlpha(rgba) {
  for (let i = 3; i < rgba.length; i += 4) if (rgba[i] < 255) return true
  return false
}

// Iniziali per il riquadro al posto della foto: "Maria Rossi" -> "MR"
export function initials(name) {
  const s = String(name ?? '').trim().split(/\s+/).filter(Boolean).slice(0, 2).map(w => [...w][0].toUpperCase()).join('')
  return s || '?'
}

// ── Prezzi in centesimi ─────────────────────────────────────────────────────
// "45", "45.5", "45,50" -> 4550; tutto il resto -> null
export function toCents(s) {
  const t = String(s ?? '').trim().replace(',', '.')
  if (!/^\d{1,5}(\.\d{1,2})?$/.test(t)) return null
  return Math.round(Number(t) * 100)
}
export const fromCents = (c) => (Number(c) / 100).toFixed(2)
export const formatChf = (c) => `CHF ${fromCents(c)}`

// Data per <input type="datetime-local"> nell'ora locale del browser
export function toLocalInput(v) {
  const d = new Date(v)
  if (Number.isNaN(d.getTime())) return ''
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`
}

// ── Schema ──────────────────────────────────────────────────────────────────
// Campo: { k, label, type (text|datetime|cents|count|bool|email|choice|tags|image|images), len (testo, singola variante), count (foto, varianti), required, fallback, area, rows, hint, en (riquadro "Versione inglese") }
const T = (k, label, len, extra = {}) => ({ k, label, type: 'text', len, ...extra })
const EN = (k, label, len, extra = {}) => T(k, label, len, { en: true, ...extra })
const ACTIVE = { k: 'active', label: 'Visibile sul sito', type: 'bool', fallback: true }
// L'ordine non è un campo del modulo: si cambia trascinando le voci (PATCH /api/admin/reorder, src/lib/reorder.mjs)

export const KINDS = {
  event: {
    model: 'event', api: '/api/admin/events', title: 'title', thumb: 'images',
    fields: [
      T('title', 'Titolo', 200, { required: true, hint: 'Es. Masterclass di composizione' }),
      { k: 'date', label: 'Data e ora', type: 'datetime', required: true },
      T('tipo', 'Tipo', 60, { fallback: 'Evento', hint: 'Concerto, Masterclass, Festival…' }),
      T('luogo', 'Luogo', 200, { hint: 'Es. Conservatorio della Svizzera italiana' }),
      T('address', 'Indirizzo (facoltativo)', 200, { hint: "Es. Via Soldino 9, 6900 Lugano. Sulla pagina dell'evento compaiono una piccola mappa di Google (si carica solo al clic) e il link per aprirla." }),
      { k: 'project', label: 'Progetto (facoltativo)', type: 'choice', hint: "Collega l'evento a un progetto: sul sito compaiono l'etichetta con il colore del progetto e il link alla sua pagina." },
      T('description', 'Descrizione', 5000, { area: true, rows: 5, hint: 'Gli a capo restano.' }),
      { k: 'images', label: 'Foto', type: 'images', count: 6 },
      ACTIVE,
      EN('title_en', 'Titolo in inglese', 200),
      EN('tipo_en', 'Tipo in inglese', 60),
      EN('description_en', 'Descrizione in inglese', 5000, { area: true, rows: 5 }),
    ],
  },
  convention: {
    model: 'convention', api: '/api/admin/convenzioni', title: 'title', thumb: 'images',
    fields: [
      T('title', 'Nome del partner', 200, { required: true, hint: 'Es. Libreria Melisa' }),
      T('subtitle', 'Agevolazione', 300, { area: true, rows: 3, hint: 'Es. Sconto 15% su tutto mostrando la tessera' }),
      T('address', 'Indirizzo (facoltativo)', 200, { hint: 'Es. Via Soldino 9, 6900 Lugano. Sul sito diventa un link a Google Maps.' }),
      { k: 'images', label: 'Foto o logo', type: 'images', count: 4 },
      ACTIVE,
      EN('title_en', 'Nome in inglese', 200),
      EN('subtitle_en', 'Agevolazione in inglese', 300, { area: true, rows: 3 }),
    ],
  },
  guida: {
    model: 'guidaSection', api: '/api/admin/guida', title: 'titolo', thumb: 'images',
    fields: [
      T('titolo', 'Titolo', 200, { required: true, hint: 'Es. 7. Borse di mobilità' }),
      T('corpo', 'Testo', 10000, { required: true, area: true, rows: 8, hint: 'Gli a capo restano.' }),
      { k: 'images', label: 'Foto', type: 'images', count: 4 },
      ACTIVE,
      EN('titolo_en', 'Titolo in inglese', 200),
      EN('corpo_en', 'Testo in inglese', 10000, { area: true, rows: 8 }),
    ],
  },
  member: {
    model: 'committeeMember', api: '/api/admin/committee', title: 'name', thumb: 'photoKey',
    fields: [
      T('name', 'Nome', 120, { required: true, hint: 'Es. Maria Rossi' }),
      T('role', 'Carica', 120, { required: true, hint: 'Es. Presidente' }),
      { k: 'email', label: 'Email', type: 'email', hint: 'Facoltativa: compare sul sito.' },
      { k: 'photoKey', label: 'Foto', type: 'image', hint: 'Facoltativa. Meglio un ritratto verticale: sul sito è in bianco e nero sul colore del sito. Senza foto compaiono le iniziali.' },
      ACTIVE,
      EN('role_en', 'Carica in inglese', 120, { hint: 'Es. President' }),
    ],
  },
  shop: {
    model: 'shopItem', api: '/api/admin/shop', title: 'name', thumb: 'images',
    fields: [
      T('name', 'Nome', 120, { required: true, hint: 'Es. Felpa ASSUML' }),
      { k: 'priceCents', label: 'Prezzo (CHF)', type: 'cents', required: true, hint: 'Es. 45 oppure 45.50' },
      T('description', 'Descrizione', 3000, { area: true, rows: 4, hint: 'Materiali, misure, colori. Gli a capo restano.' }),
      { k: 'variants', label: 'Varianti (facoltative)', type: 'tags', count: 12, len: 20, hint: 'Taglie o colori separati da virgola, es. S, M, L, XL. Chi compra deve sceglierne una.' },
      { k: 'stock', label: 'Pezzi disponibili (facoltativo)', type: 'count', hint: "Vuoto = senza limite. Scende a ogni ordine e risale se l'ordine viene annullato. A 0 l'articolo risulta esaurito." },
      { k: 'images', label: 'Foto', type: 'images', count: 6 },
      { k: 'published', label: 'In vendita (visibile nello shop)', type: 'bool', fallback: false },
      { k: 'soldOut', label: 'Esaurito', type: 'bool', fallback: false },
      { ...ACTIVE, label: 'Non archiviato' },
      EN('name_en', 'Nome in inglese', 120),
      EN('description_en', 'Descrizione in inglese', 3000, { area: true, rows: 4 }),
    ],
  },
}

const str = (v) => (typeof v === 'string' ? v.trim() : '')

// Valida e ripulisce il corpo di una richiesta. { ok: true, data } con SOLO i campi dello schema, oppure { ok: false, error }.
export function normalize(kind, input) {
  const spec = KINDS[kind]
  if (!spec) return { ok: false, error: 'Tipo sconosciuto' }
  const o = input && typeof input === 'object' && !Array.isArray(input) ? input : {}
  const data = {}
  for (const f of spec.fields) {
    const v = o[f.k]
    const fail = (m) => ({ ok: false, error: `${f.label}: ${m}` })
    if (f.type === 'text') {
      const s = str(v)
      if (s.length > f.len) return fail(`massimo ${f.len} caratteri`)
      if (f.required && !s) return fail('campo obbligatorio')
      data[f.k] = s || (f.fallback ?? null)
    } else if (f.type === 'datetime') {
      const d = typeof v === 'string' && v ? new Date(v) : null
      if (!d || Number.isNaN(d.getTime())) return fail(f.required ? 'data obbligatoria' : 'data non valida')
      data[f.k] = d
    } else if (f.type === 'cents') {
      if (typeof v !== 'number' || !Number.isInteger(v) || v < 0 || v > 1000000) return fail('importo da 0 a 10000 CHF, al massimo due decimali')
      data[f.k] = v
    } else if (f.type === 'count') {
      if (v === '' || v == null) data[f.k] = null
      else if (!Number.isInteger(v) || v < 0 || v > 100000) return fail('numero intero da 0 a 100000, oppure vuoto')
      else data[f.k] = v
    } else if (f.type === 'bool') {
      data[f.k] = typeof v === 'boolean' ? v : f.fallback
    } else if (f.type === 'email') {
      const s = str(v)
      if (s && (s.length > 254 || !/^[^\s@<>"?&]+@[^\s@<>"?&]+\.[^\s@<>"?&]+$/.test(s))) return fail('indirizzo non valido')
      data[f.k] = s || null
    } else if (f.type === 'choice') {
      // slug di un progetto; l'esistenza la controlla la pagina pubblica (un progetto non pubblicato non compare)
      const s = str(v)
      if (s && !SLUG_RE.test(s)) return fail('scelta non valida')
      data[f.k] = s || null
    } else if (f.type === 'tags') {
      const a = Array.isArray(v) ? v : str(v).split(',')
      const u = [...new Set(a.map(x => String(x ?? '').trim()).filter(Boolean))]
      if (u.length > f.count) return fail(`al massimo ${f.count}`)
      if (u.some(x => x.length > f.len || /[\u0000-\u001f<>]/.test(x))) return fail(`ognuna al massimo ${f.len} caratteri, senza < e >`)
      data[f.k] = u
    } else if (f.type === 'image') {
      if (v == null || v === '') data[f.k] = null
      else if (!isImageKey(v)) return fail('immagine non valida')
      else data[f.k] = v
    } else if (f.type === 'images') {
      const a = v == null ? [] : v
      if (!Array.isArray(a) || !a.every(isImageKey)) return fail('immagini non valide')
      const u = [...new Set(a)]
      if (u.length > f.count) return fail(`al massimo ${f.count}`)
      data[f.k] = u
    }
  }
  return { ok: true, data }
}

// Riga del DB -> valori del modulo (stringhe per i campi di testo)
export function toForm(kind, item = {}) {
  const out = {}
  for (const f of KINDS[kind].fields) {
    const v = item?.[f.k]
    if (f.type === 'datetime') out[f.k] = v ? toLocalInput(v) : ''
    else if (f.type === 'cents') out[f.k] = Number.isInteger(v) ? fromCents(v) : ''
    else if (f.type === 'count') out[f.k] = Number.isInteger(v) ? String(v) : ''
    else if (f.type === 'tags') out[f.k] = Array.isArray(v) ? v.join(', ') : ''
    else if (f.type === 'images') out[f.k] = Array.isArray(v) ? v : []
    else if (f.type === 'image') out[f.k] = v ?? null
    else if (f.type === 'bool') out[f.k] = typeof v === 'boolean' ? v : f.fallback
    else out[f.k] = v ?? (f.fallback ?? '')
  }
  return out
}

// Valori del modulo -> corpo JSON per POST/PATCH (il server rivalida tutto con normalize)
export function toBody(kind, form) {
  const out = {}
  for (const f of KINDS[kind].fields) {
    const v = form?.[f.k]
    if (f.type === 'datetime') { const d = new Date(v); out[f.k] = v && !Number.isNaN(d.getTime()) ? d.toISOString() : '' }
    else if (f.type === 'cents') out[f.k] = toCents(v)
    else if (f.type === 'count') out[f.k] = v === '' || v == null ? null : Number(v)
    else out[f.k] = v
  }
  return out
}
