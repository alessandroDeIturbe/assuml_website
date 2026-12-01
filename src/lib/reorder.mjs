// Riordino per trascinamento (V5): tipi riordinabili e validazione dell'elenco. Puro, testato in tests/reorder.test.mjs.
import { SLUG_RE, RESERVED } from './projects.mjs'

// tipo (come in KINDS di collections.mjs, più i progetti) -> modello Prisma
export const ORDERABLE = { member: 'committeeMember', guida: 'guidaSection', shop: 'shopItem', convention: 'convention', project: 'project' }
export const ORDER_STEP = 10
const ID_RE = /^[A-Za-z0-9_-]{1,64}$/
// i progetti tengono order tra -999 e 999 (normalizeProject): al massimo 99 con passo 10
const MAX = { project: 99 }

// Corpo { kind, ids } -> { ok, kind, model, ids } oppure { ok: false, error }. Per i progetti gli id sono gli slug.
export function parseReorder(body) {
  const kind = body?.kind
  const ids = body?.ids
  if (typeof kind !== 'string' || !Object.hasOwn(ORDERABLE, kind)) return { ok: false, error: 'Tipo non riordinabile' }
  if (!Array.isArray(ids) || ids.length === 0 || ids.length > (MAX[kind] ?? 500)) return { ok: false, error: 'Elenco non valido' }
  const re = kind === 'project' ? SLUG_RE : ID_RE
  if (!ids.every(id => typeof id === 'string' && re.test(id))) return { ok: false, error: 'Voce non valida' }
  if (kind === 'project' && ids.some(id => RESERVED.has(id))) return { ok: false, error: 'Voce non valida' }
  if (new Set(ids).size !== ids.length) return { ok: false, error: 'Voci ripetute' }
  return { ok: true, kind, model: ORDERABLE[kind], ids }
}

// Posizione -> valore di order: 10, 20, 30… (le voci nuove vanno in fondo con max + 10)
export const orderValues = (ids) => ids.map((id, i) => ({ id, order: (i + 1) * ORDER_STEP }))

// Riordino di un elenco filtrato: le voci visibili si scambiano tra i loro posti, le altre restano dove sono
export function mergeOrder(allIds, shownIds) {
  const shown = new Set(shownIds)
  let j = 0
  return allIds.map(id => (shown.has(id) ? shownIds[j++] : id))
}
