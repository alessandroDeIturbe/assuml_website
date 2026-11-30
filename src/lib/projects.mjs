// Progetti: una riga Project per progetto, tutti con la stessa forma (normalizeProject) e lo stesso editor.
// cisiamo e ramificazioni hanno in più un indirizzo storico (link esterni, QR, footer): stesso template, altro percorso.
import { isImageKey } from './collections.mjs'

export const SLUG_RE = /^[a-z0-9-]{2,40}$/
export const ALIASES = { cisiamo: '/cisiamo', ramificazioni: '/ramificazioni' }
export const hrefFor = (slug) => (Object.hasOwn(ALIASES, slug) ? ALIASES[slug] : `/progetti/${slug}`)
// statuto, sostienici e shop sono righe di impostazioni, non progetti
export const RESERVED = new Set(['statuto', 'sostienici', 'shop', 'nuovo', 'new', 'admin', 'api', 'progetti', 'projects', 'index'])
// Feed degli episodi: solo YouTube, così il server non scarica indirizzi arbitrari
export const FEED_RE = /^https:\/\/www\.youtube\.com\/feeds\/videos\.xml\?(user|channel_id)=[A-Za-z0-9_-]{1,64}$/
// Nomi dei 9 toni di src/lib/spectrum.js, nello stesso ordine
export const TONES = ['Rosso', 'Ambra', 'Oliva', 'Verde', 'Ciano', 'Turchese', 'Menta', 'Lime', 'Acido']
export const MAX_PROJECT_CHARS = 100000
export const MAX_PROJECT_BYTES = 200000

export function slugify(name) {
  return String(name ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '')
}

export function slugError(slug) {
  if (typeof slug !== 'string' || !SLUG_RE.test(slug)) return 'Slug non valido: da 2 a 40 caratteri tra lettere minuscole, numeri e trattino'
  if (/^-|-$/.test(slug)) return 'Lo slug non può iniziare o finire con un trattino'
  if (RESERVED.has(slug)) return 'Slug riservato: scegline un altro'
  return null
}

export function isHttpUrl(s) {
  try {
    const u = new URL(s)
    return (u.protocol === 'https:' || u.protocol === 'http:') && !u.username && !u.password
  } catch { return false }
}

// Link e partner: http(s) senza credenziali, mailto:, oppure una pagina del sito (/percorso, non //)
export function isLinkUrl(s) {
  if (typeof s !== 'string') return false
  if (/^\/(?!\/)[^\s\\]*$/.test(s)) return true
  if (/^mailto:[^\s@/]+@[^\s@/]+\.[^\s@/]+$/i.test(s)) return true
  return isHttpUrl(s)
}

const str = (v) => (typeof v === 'string' ? v.trim() : '')

// Valida e ripulisce il contenuto di un progetto. Restituisce SEMPRE value (ripulito); ok=false con il primo errore.
export function normalizeProject(input) {
  const o = input && typeof input === 'object' && !Array.isArray(input) ? input : {}
  const errors = []
  const text = (v, max, label, required = false) => {
    const s = str(v)
    if (required && !s) errors.push(`${label}: campo obbligatorio`)
    if (s.length > max) errors.push(`${label}: massimo ${max} caratteri`)
    return s.slice(0, max)
  }
  const url = (v, label, required) => {
    const s = str(v)
    if (!s) { if (required) errors.push(`${label}: manca l'indirizzo`); return '' }
    // un indirizzo non valido non resta nel valore: le pagine pubbliche usano value anche quando ok è false
    if (s.length > 500 || !isLinkUrl(s)) { errors.push(`${label}: usa un indirizzo http:// o https://, mailto: oppure una pagina del sito che inizia con /`); return '' }
    return s
  }
  // foto: solo chiavi img/<sha256>.<ext> caricate dall'admin, mai URL arbitrari
  const img = (v, label) => {
    if (v == null || v === '') return null
    if (!isImageKey(v)) { errors.push(`${label}: immagine non valida`); return null }
    return v
  }
  const list = (v, max, label, fn) => {
    const a = Array.isArray(v) ? v : []
    if (a.length > max) errors.push(`${label}: massimo ${max} elementi`)
    return a.slice(0, max).map(fn).filter(Boolean)
  }
  const feed = str(o.feed)
  if (feed && !FEED_RE.test(feed)) errors.push('Feed YouTube: usa https://www.youtube.com/feeds/videos.xml?user=… oppure ?channel_id=…')
  const value = {
    name: text(o.name, 120, 'Titolo', true),
    subtitle: text(o.subtitle, 200, 'Sottotitolo'),
    description: text(o.description, 5000, 'Descrizione'),
    name_en: text(o.name_en, 120, 'Titolo in inglese'),
    subtitle_en: text(o.subtitle_en, 200, 'Sottotitolo in inglese'),
    description_en: text(o.description_en, 5000, 'Descrizione in inglese'),
    kicker: text(o.kicker, 120, 'Etichetta sopra il titolo'),
    kicker_en: text(o.kicker_en, 120, 'Etichetta sopra il titolo in inglese'),
    cover: img(o.cover, 'Logo della testata'),
    feed: feed && FEED_RE.test(feed) ? feed : '',
    eventsTitle: text(o.eventsTitle, 120, 'Titolo degli appuntamenti'),
    eventsTitle_en: text(o.eventsTitle_en, 120, 'Titolo degli appuntamenti in inglese'),
    partnersTitle: text(o.partnersTitle, 120, 'Titolo dei partner'),
    partnersTitle_en: text(o.partnersTitle_en, 120, 'Titolo dei partner in inglese'),
    sections: list(o.sections, 20, 'Sezioni', (s, i) => {
      const n = `Sezione ${i + 1}`
      const v = {
        kicker: text(s?.kicker, 120, `${n}, etichetta`), kicker_en: text(s?.kicker_en, 120, `${n}, etichetta in inglese`),
        title: text(s?.title, 120, `${n}, titolo`), title_en: text(s?.title_en, 120, `${n}, titolo in inglese`),
        text: text(s?.text, 5000, `${n}, testo`), text_en: text(s?.text_en, 5000, `${n}, testo in inglese`),
        image: img(s?.image, `${n}, foto`), alt: text(s?.alt, 200, `${n}, descrizione della foto`), alt_en: text(s?.alt_en, 200, `${n}, descrizione della foto in inglese`),
      }
      return v.title || v.text || v.image ? v : null
    }),
    links: list(o.links, 20, 'Link', (l, i) => {
      const label = text(l?.label, 80, `Link ${i + 1}, etichetta`)
      const label_en = text(l?.label_en, 80, `Link ${i + 1}, etichetta in inglese`)
      const u = url(l?.url, `Link ${i + 1}`, !!label)
      return u ? { label: label || u, label_en, url: u, hero: l?.hero === true } : null
    }),
    partners: list(o.partners, 40, 'Partner', (p, i) => {
      const name = text(p?.name, 120, `Partner ${i + 1}, nome`)
      const u = url(p?.url, `Partner ${i + 1}`, false)
      if (!name && u) errors.push(`Partner ${i + 1}: manca il nome`)
      const role = text(p?.role, 120, `Partner ${i + 1}, ruolo`)
      const role_en = text(p?.role_en, 120, `Partner ${i + 1}, ruolo in inglese`)
      const logo = img(p?.logo, `Partner ${i + 1}, logo`)
      return name ? { name, role, role_en, url: u, logo } : null
    }),
    events: list(o.events, 40, 'Appuntamenti', (e, i) => {
      const n = `Appuntamento ${i + 1}`
      const title = text(e?.title, 120, `${n}, titolo`)
      const date = str(e?.date)
      if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) errors.push(`${n}: data non valida`)
      const place = text(e?.place, 120, `${n}, luogo`)
      const body = text(e?.text, 1000, `${n}, dettagli`)
      if (!title && (date || place || body)) errors.push(`${n}: manca il titolo`)
      return title ? {
        title, title_en: text(e?.title_en, 120, `${n}, titolo in inglese`), date, place, place_en: text(e?.place_en, 120, `${n}, luogo in inglese`),
        text: body, text_en: text(e?.text_en, 1000, `${n}, dettagli in inglese`),
      } : null
    }),
    tone: Number.isInteger(o.tone) && o.tone >= 0 && o.tone <= 8 ? o.tone : 4,
    order: Number.isInteger(o.order) && Math.abs(o.order) <= 999 ? o.order : 0,
    published: o.published === true,
    archived: o.archived === true,
  }
  if (value.archived) value.published = false
  if (JSON.stringify(value).length > MAX_PROJECT_CHARS) errors.push('Contenuto troppo lungo')
  return errors.length ? { ok: false, error: errors[0], errors, value } : { ok: true, value }
}

// Elenco per l'admin, per /progetti e per il menu: tutte le righe Project tranne quelle con slug riservato (statuto)
export function listProjects(rows) {
  const iso = (d) => (d ? new Date(d).toISOString() : null)
  return rows.filter(r => !RESERVED.has(r.slug)).map(r => {
    const v = normalizeProject(r.content).value
    return {
      slug: r.slug, name: v.name || r.slug, subtitle: v.subtitle, name_en: v.name_en, subtitle_en: v.subtitle_en, published: v.published, archived: v.archived, order: v.order, tone: v.tone,
      updatedAt: iso(r.updatedAt), href: hrefFor(r.slug), editHref: `/admin/progetti/${r.slug}`,
    }
  }).sort((a, b) => a.order - b.order || a.name.localeCompare(b.name, 'it'))
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", '#39': "'" }
const decode = (s) => s.replace(/&(amp|lt|gt|quot|apos|#39);/g, (_, e) => ENTITIES[e])

// Ultimi 8 video da un feed Atom di YouTube (testo XML); [] se il testo non è un feed
export function parseYoutubeFeed(xml) {
  const out = []
  for (const m of String(xml ?? '').matchAll(/<entry>([\s\S]*?)<\/entry>/g)) {
    const e = m[1]
    const id = e.match(/<yt:videoId>([A-Za-z0-9_-]{6,20})<\/yt:videoId>/)?.[1]
    if (!id) continue
    const title = decode(e.match(/<title>([\s\S]*?)<\/title>/)?.[1] ?? '').trim().slice(0, 200) || '—'
    const date = e.match(/<published>(\d{4}-\d{2}-\d{2})/)?.[1] ?? ''
    out.push({ id, title, date, url: `https://www.youtube.com/watch?v=${id}`, thumb: `https://i.ytimg.com/vi/${id}/mqdefault.jpg` })
    if (out.length === 8) break
  }
  return out
}
