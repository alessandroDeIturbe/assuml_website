// Progetti (WP4): una riga Project per progetto. I due storici (cisiamo, ramificazioni) hanno editor e forma propri e non passano da qui.
export const SLUG_RE = /^[a-z0-9-]{2,40}$/
export const LEGACY = {
  cisiamo:       { name: 'CiSiamo Podcast', subtitle: 'Il podcast degli studenti', href: '/cisiamo' },
  ramificazioni: { name: 'Festival Ramificazioni', subtitle: 'Il festival di ASSUML', href: '/ramificazioni' },
}
export const RESERVED = new Set(['statuto', 'cisiamo', 'ramificazioni', 'nuovo', 'new', 'admin', 'api', 'progetti', 'projects', 'index'])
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

const str = (v) => (typeof v === 'string' ? v.trim() : '')

// Valida e ripulisce il contenuto di un progetto generico. Restituisce SEMPRE value (ripulito); ok=false con il primo errore.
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
    if (s.length > 500 || !isHttpUrl(s)) { errors.push(`${label}: usa un indirizzo http:// o https:// valido`); return '' }
    return s
  }
  const list = (v, max, label, fn) => {
    const a = Array.isArray(v) ? v : []
    if (a.length > max) errors.push(`${label}: massimo ${max} elementi`)
    return a.slice(0, max).map(fn).filter(Boolean)
  }
  const value = {
    name: text(o.name, 120, 'Titolo', true),
    subtitle: text(o.subtitle, 200, 'Sottotitolo'),
    description: text(o.description, 5000, 'Descrizione'),
    name_en: text(o.name_en, 120, 'Titolo in inglese'),
    subtitle_en: text(o.subtitle_en, 200, 'Sottotitolo in inglese'),
    description_en: text(o.description_en, 5000, 'Descrizione in inglese'),
    sections: list(o.sections, 20, 'Sezioni', (s, i) => {
      const title = text(s?.title, 120, `Sezione ${i + 1}, titolo`)
      const body = text(s?.text, 5000, `Sezione ${i + 1}, testo`)
      return title || body ? { title, text: body } : null
    }),
    links: list(o.links, 20, 'Link', (l, i) => {
      const label = text(l?.label, 80, `Link ${i + 1}, etichetta`)
      const u = url(l?.url, `Link ${i + 1}`, !!label)
      return u ? { label: label || u, url: u } : null
    }),
    partners: list(o.partners, 40, 'Partner', (p, i) => {
      const name = text(p?.name, 120, `Partner ${i + 1}, nome`)
      const u = url(p?.url, `Partner ${i + 1}`, false)
      if (!name && u) errors.push(`Partner ${i + 1}: manca il nome`)
      return name ? { name, url: u } : null
    }),
    events: list(o.events, 40, 'Appuntamenti', (e, i) => {
      const title = text(e?.title, 120, `Appuntamento ${i + 1}, titolo`)
      const date = str(e?.date)
      if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) errors.push(`Appuntamento ${i + 1}: data non valida`)
      const place = text(e?.place, 120, `Appuntamento ${i + 1}, luogo`)
      const body = text(e?.text, 1000, `Appuntamento ${i + 1}, dettagli`)
      if (!title && (date || place || body)) errors.push(`Appuntamento ${i + 1}: manca il titolo`)
      return title ? { title, date, place, text: body } : null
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

// Elenco per l'admin e per /progetti: i due storici sempre presenti, poi i generici; righe con slug riservato escluse
export function listProjects(rows) {
  const iso = (d) => (d ? new Date(d).toISOString() : null)
  const items = Object.entries(LEGACY).map(([slug, meta]) => ({
    slug, name: meta.name, subtitle: meta.subtitle, legacy: true, published: true, archived: false, order: -1000,
    updatedAt: iso(rows.find(r => r.slug === slug)?.updatedAt), href: meta.href, editHref: `/admin/projects/${slug}`,
  }))
  for (const r of rows) {
    if (RESERVED.has(r.slug)) continue
    const v = normalizeProject(r.content).value
    items.push({
      slug: r.slug, name: v.name || r.slug, subtitle: v.subtitle, name_en: v.name_en, subtitle_en: v.subtitle_en, legacy: false, published: v.published, archived: v.archived, order: v.order,
      updatedAt: iso(r.updatedAt), href: `/progetti/${r.slug}`, editHref: `/admin/progetti/${r.slug}`,
    })
  }
  return items.sort((a, b) => a.order - b.order || a.name.localeCompare(b.name, 'it'))
}
