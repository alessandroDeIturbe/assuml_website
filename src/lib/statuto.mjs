// Statuto dell'associazione (WP2): metadati nella riga Project con slug 'statuto', file PDF immutabili nello storage.
// Forma: { current: key | null, versions: [{ key, name, size, sha256, uploadedAt, uploadedBy }] }, versione più recente per prima.
export const STATUTO_SLUG = 'statuto'
export const MAX_STATUTO_BYTES = 10 * 1024 * 1024
export const STATUTO_FALLBACK = '/documents/statuto_AS_v151208_def.pdf'
const KEY_RE = /^statuto\/\d{8}T\d{6}Z-[0-9a-f]{8}\.pdf$/

// statuto/<YYYYMMDDTHHMMSSZ>-<prime 8 cifre dello SHA-256>.pdf
export function statutoKey(date, sha256) {
  const ts = new Date(date).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
  return `statuto/${ts}-${String(sha256).slice(0, 8)}.pdf`
}

// Nome mostrato e usato nel download: niente percorsi, caratteri di controllo o virgolette; sempre .pdf
export function cleanPdfName(raw) {
  let s = String(raw ?? '')
  try { s = decodeURIComponent(s) } catch {}
  s = s.split(/[\\/]/).pop().normalize('NFKC').replace(/[\u0000-\u001f\u007f"<>|:*?]/g, '').replace(/\s+/g, ' ').trim()
  s = s.replace(/\.pdf$/i, '').slice(0, 100).trim()
  return `${s || 'statuto'}.pdf`
}

const isVersion = (v) => !!v && typeof v === 'object' && KEY_RE.test(v.key) && typeof v.name === 'string'
  && Number.isFinite(v.size) && /^[0-9a-f]{64}$/.test(v.sha256) && !Number.isNaN(Date.parse(v.uploadedAt)) && typeof v.uploadedBy === 'string'

// Legge il JSON salvato scartando ciò che non è valido; un puntatore a una versione inesistente diventa null
export function parseStatuto(content) {
  const c = content && typeof content === 'object' ? content : {}
  const versions = Array.isArray(c.versions) ? c.versions.filter(isVersion) : []
  const current = versions.some(v => v.key === c.current) ? c.current : null
  return { current, versions }
}

export function currentVersion(state) {
  return state.versions.find(v => v.key === state.current) ?? null
}

// La nuova versione diventa quella attuale; le precedenti restano (nessuna cancellazione)
export function addVersion(state, v) {
  return { current: v.key, versions: [v, ...state.versions.filter(x => x.key !== v.key)] }
}

// Sposta solo il puntatore; null se la versione non esiste
export function setCurrent(state, key) {
  return state.versions.some(v => v.key === key) ? { ...state, current: key } : null
}

// Impronta di versione della riga per il controllo di concorrenza: updatedAt ISO, '' se la riga non esiste
export function versionStamp(row) {
  return row?.updatedAt ? new Date(row.updatedAt).toISOString() : ''
}
