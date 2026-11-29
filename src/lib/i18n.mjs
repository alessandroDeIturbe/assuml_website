// Lingua del sito: funzioni pure, testate in tests/i18n.test.mjs. I dizionari li unisce src/lib/dict.js; la lingua la legge src/lib/lang.js (cookie).
export const normLang = (v) => (v === 'en' ? 'en' : 'it')
export const dateLocale = (lang) => (lang === 'en' ? 'en-GB' : 'it-IT')

export function lookup(dict, keyPath) {
  let v = dict
  for (const k of String(keyPath).split('.')) v = v?.[k]
  return v
}

// t(chiave, { nome: valore }): cerca nel dizionario, poi nel ripiego (italiano), infine restituisce la chiave; sostituisce {nome}
export function makeT(dict, fallback = null) {
  return (key, vars) => {
    let s = lookup(dict, key)
    if (s === undefined && fallback) s = lookup(fallback, key)
    if (s === undefined) return key
    if (vars && typeof s === 'string') s = s.replace(/\{(\w+)\}/g, (m, k) => (Object.hasOwn(vars, k) ? String(vars[k]) : m))
    return s
  }
}

// Campo tradotto di una riga del DB: <campo>_en se la lingua è inglese e il testo non è vuoto, altrimenti il campo italiano
export function pickLang(row, field, lang) {
  const en = lang === 'en' ? row?.[`${field}_en`] : null
  return typeof en === 'string' && en.trim() ? en : row?.[field]
}

// Unisce il dizionario base con i file per pagina ({ it: {...}, en: {...} } sotto il loro namespace)
export function mergePages(base, pages, lang) {
  const out = { ...base }
  for (const [ns, d] of Object.entries(pages)) out[ns] = d?.[lang] ?? {}
  return out
}
