// Pagina Sostienici (V5): quote sostenitore e testo del pop-up nella riga Project 'sostienici' (come lo statuto, nessuna migrazione).
// Senza riga salvata la pagina usa i testi dei dizionari (sostienici.tier*, sostienici.howToDefault).
export const SUPPORT_SLUG = 'sostienici'
export const SUPPORT_EMAIL = 'studenti@conservatorio.ch'
export const MAX_TIERS = 8
// Quote di partenza: chiavi dei dizionari (namespace sostienici) e importo annuo in CHF
export const DEFAULT_TIERS = [
  { name: 'tierBase', desc: 'tierBaseDesc', amount: 50 },
  { name: 'tierPlus', desc: 'tierPlusDesc', amount: 150 },
  { name: 'tierInst', desc: 'tierInstDesc', amount: 500 },
]
const EMAIL_RE = /^[^\s@<>"?&]+@[^\s@<>"?&]+\.[^\s@<>"?&]+$/
const str = (v) => (typeof v === 'string' ? v.trim() : '')

// Valida e ripulisce. Restituisce SEMPRE value; ok=false con il primo errore
export function normalizeSupport(input) {
  const o = input && typeof input === 'object' && !Array.isArray(input) ? input : {}
  const errors = []
  const text = (v, max, label) => {
    const s = str(v)
    if (s.length > max) errors.push(`${label}: massimo ${max} caratteri`)
    return s.slice(0, max)
  }
  const list = Array.isArray(o.tiers) ? o.tiers : []
  if (list.length > MAX_TIERS) errors.push(`Quote: al massimo ${MAX_TIERS}`)
  const tiers = list.slice(0, MAX_TIERS).map((t, i) => {
    const n = `Quota ${i + 1}`
    const name = text(t?.name, 80, `${n}, nome`)
    if (!name) { errors.push(`${n}: manca il nome`); return null }
    const amount = t?.amount
    const okAmount = Number.isInteger(amount) && amount >= 1 && amount <= 100000
    if (!okAmount) errors.push(`${n}: importo intero da 1 a 100000 CHF`)
    return {
      name, name_en: text(t?.name_en, 80, `${n}, nome in inglese`), amount: okAmount ? amount : 0,
      desc: text(t?.desc, 300, `${n}, descrizione`), desc_en: text(t?.desc_en, 300, `${n}, descrizione in inglese`),
    }
  }).filter(Boolean)
  const email = str(o.email)
  if (email && (email.length > 254 || !EMAIL_RE.test(email))) errors.push('Email: indirizzo non valido')
  const value = {
    tiers,
    howTo: text(o.howTo, 3000, 'Come diventare sostenitore'),
    howTo_en: text(o.howTo_en, 3000, 'Come diventare sostenitore in inglese'),
    email: email.length <= 254 && EMAIL_RE.test(email) ? email : '',
  }
  return errors.length ? { ok: false, error: errors[0], errors, value } : { ok: true, value }
}

// Contenuto iniziale dell'editor admin quando la riga non esiste: i testi attuali dei dizionari (it, en = oggetti sostienici)
export function supportDefaults(it, en) {
  return {
    tiers: DEFAULT_TIERS.map(d => ({ name: it[d.name], name_en: en[d.name], amount: d.amount, desc: it[d.desc], desc_en: en[d.desc] })),
    howTo: it.howToDefault, howTo_en: en.howToDefault, email: SUPPORT_EMAIL,
  }
}

// Dati per la pagina pubblica nella lingua scelta; t = traduttore (tFor(lang))
export function supportView(content, lang, t) {
  const v = normalizeSupport(content).value
  const pick = (o, k) => (lang === 'en' && o[`${k}_en`] ? o[`${k}_en`] : o[k])
  const saved = v.tiers.filter(x => x.amount > 0)
  const tiers = saved.length
    ? saved.map(x => ({ name: pick(x, 'name'), amount: x.amount, desc: pick(x, 'desc') }))
    : DEFAULT_TIERS.map(d => ({ name: t(`sostienici.${d.name}`), amount: d.amount, desc: t(`sostienici.${d.desc}`) }))
  return { tiers, howTo: pick(v, 'howTo') || t('sostienici.howToDefault'), email: v.email || SUPPORT_EMAIL }
}
