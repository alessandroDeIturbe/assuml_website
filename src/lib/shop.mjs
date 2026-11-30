// Shop con carrello (V5): funzioni pure, testate in tests/shop.test.mjs.
// Il browser manda solo id, variante e quantità: prezzi, varianti e disponibilità si ricalcolano qui dai dati del DB.
export const SHOP_SLUG = 'shop'
export const MAX_LINES = 10
export const MAX_QTY = 10
export const MAX_OPEN_ORDERS = 3
export const MAX_TOTAL_CENTS = 200000
export const STRIPE_MIN_CENTS = 50
export const OPEN_STATUSES = ['PENDING_PAYMENT', 'RECEIPT_SUBMITTED']
export const RECEIPT_PREFIX = 'shop-receipts'
export const RECEIPT_TYPES = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }
export const MAX_RECEIPT_BYTES = 10 * 1024 * 1024
export const ORDER_ID_RE = /^[A-Za-z0-9_-]{1,64}$/
// Etichette per l'admin; le pagine pubbliche usano i dizionari (shop.status_<STATO>)
export const STATUS_IT = { PENDING_PAYMENT: 'Da pagare', RECEIPT_SUBMITTED: 'Ricevuta da verificare', PAID: 'Pagato, da consegnare', PICKED_UP: 'Ritirato', CANCELLED: 'Annullato' }

// Carrello dal browser -> righe pulite (le righe uguali si sommano) oppure il primo errore
export function parseCart(input) {
  if (!Array.isArray(input) || input.length === 0) return { ok: false, error: 'Il carrello è vuoto' }
  const merged = new Map()
  for (const l of input) {
    const itemId = typeof l?.itemId === 'string' ? l.itemId : ''
    const variant = typeof l?.variant === 'string' ? l.variant.trim() : ''
    if (!ORDER_ID_RE.test(itemId)) return { ok: false, error: 'Articolo non valido' }
    if (variant.length > 20) return { ok: false, error: 'Variante non valida' }
    const k = `${itemId}\n${variant}`
    const qty = (merged.get(k)?.qty ?? 0) + (Number.isInteger(l?.qty) ? l.qty : NaN)
    if (!Number.isInteger(l?.qty) || l.qty < 1 || qty > MAX_QTY) return { ok: false, error: `Quantità da 1 a ${MAX_QTY} per articolo` }
    merged.set(k, { itemId, variant, qty })
  }
  if (merged.size > MAX_LINES) return { ok: false, error: `Al massimo ${MAX_LINES} righe per ordine` }
  return { ok: true, cart: [...merged.values()] }
}

export const isBuyable = (it) => !!it && it.active === true && it.published === true && it.soldOut !== true && (it.stock == null || it.stock > 0)

// Righe del carrello + righe ShopItem del DB -> righe d'ordine con nome e prezzo del DB, totale, pezzi da scalare per articolo
export function priceCart(cart, items) {
  const byId = new Map(items.map(i => [i.id, i]))
  const need = new Map()
  const lines = []
  for (const l of cart) {
    const it = byId.get(l.itemId)
    if (!isBuyable(it)) return { ok: false, error: `«${it?.name ?? 'Articolo'}» non è più disponibile` }
    const variants = Array.isArray(it.variants) ? it.variants : []
    if (variants.length ? !variants.includes(l.variant) : l.variant !== '') return { ok: false, error: `Scegli una variante valida per «${it.name}»` }
    if (!Number.isInteger(it.priceCents) || it.priceCents <= 0) return { ok: false, error: `«${it.name}» non si può ordinare online` }
    need.set(it.id, (need.get(it.id) ?? 0) + l.qty)
    lines.push({ itemId: it.id, name: it.name, variant: l.variant || null, qty: l.qty, unitCents: it.priceCents })
  }
  for (const [id, qty] of need) {
    const it = byId.get(id)
    if (it.stock != null && qty > it.stock) return { ok: false, error: it.stock === 1 ? `Disponibile solo 1 pezzo di «${it.name}»` : `Disponibili solo ${it.stock} pezzi di «${it.name}»` }
  }
  const totalCents = lines.reduce((s, l) => s + l.unitCents * l.qty, 0)
  if (totalCents > MAX_TOTAL_CENTS) return { ok: false, error: 'Ordine troppo grande per il sito: scrivici' }
  return { ok: true, lines, totalCents, need: [...need].map(([itemId, qty]) => ({ itemId, qty })) }
}

// Azioni ammesse: stato di partenza, metodo richiesto (null = tutti), stato d'arrivo. Da PAID si va solo a PICKED_UP.
export const TRANSITIONS = {
  receipt: { from: ['PENDING_PAYMENT'], method: 'MANUAL', to: 'RECEIPT_SUBMITTED' },
  reject:  { from: ['RECEIPT_SUBMITTED'], method: 'MANUAL', to: 'PENDING_PAYMENT' },
  confirm: { from: ['RECEIPT_SUBMITTED'], method: 'MANUAL', to: 'PAID' },
  paid:    { from: ['PENDING_PAYMENT'], method: 'STRIPE', to: 'PAID' },
  pickup:  { from: ['PAID'], method: null, to: 'PICKED_UP' },
  cancel:  { from: ['PENDING_PAYMENT', 'RECEIPT_SUBMITTED'], method: null, to: 'CANCELLED' },
}
export function canDo(action, order) {
  const t = Object.hasOwn(TRANSITIONS, action) ? TRANSITIONS[action] : null
  return !!t && !!order && t.from.includes(order.status) && (!t.method || t.method === order.method)
}

// Causale del bonifico/TWINT: l'admin riconosce il pagamento dall'estratto conto
export const payReference = (id) => `ASSUML-${String(id ?? '').slice(-8).toUpperCase()}`
export const shopReceiptKey = (userId, orderId, rand, ext) => `${RECEIPT_PREFIX}/${userId}/${orderId}_${rand}.${ext}`

// IBAN svizzero o del Liechtenstein (21 caratteri) con controllo mod 97
export function isIban(s) {
  const t = String(s ?? '').replace(/\s+/g, '').toUpperCase()
  if (!/^(CH|LI)\d{2}[0-9A-Z]{17}$/.test(t)) return false
  let m = 0
  for (const c of t.slice(4) + t.slice(0, 4)) {
    const d = /[A-Z]/.test(c) ? String(c.charCodeAt(0) - 55) : c
    for (const x of d) m = (m * 10 + Number(x)) % 97
  }
  return m === 1
}
export const formatIban = (s) => String(s ?? '').replace(/\s+/g, '').toUpperCase().replace(/(.{4})/g, '$1 ').trim()

// Impostazioni dello shop (riga Project 'shop'): restituisce SEMPRE value (ripulito); ok=false con il primo errore
export function normalizeShopSettings(input) {
  const o = input && typeof input === 'object' && !Array.isArray(input) ? input : {}
  const errors = []
  const text = (k, max, label) => {
    const s = typeof o[k] === 'string' ? o[k].trim() : ''
    if (s.length > max) errors.push(`${label}: massimo ${max} caratteri`)
    return s.slice(0, max)
  }
  const iban = text('iban', 42, 'IBAN')
  if (iban && !isIban(iban)) errors.push('IBAN non valido: serve un conto svizzero (CH) o del Liechtenstein (LI)')
  const value = {
    beneficiary: text('beneficiary', 120, 'Intestatario'),
    iban: iban && isIban(iban) ? formatIban(iban) : '',
    twint: text('twint', 60, 'TWINT'),
    note: text('note', 500, 'Nota per il pagamento'),
    note_en: text('note_en', 500, 'Nota per il pagamento in inglese'),
    pickup: text('pickup', 1000, 'Istruzioni di ritiro'),
    pickup_en: text('pickup_en', 1000, 'Istruzioni di ritiro in inglese'),
    stripe: o.stripe !== false,
    manual: o.manual !== false,
  }
  if (value.manual && !value.iban && !value.twint) errors.push('Per il pagamento con ricevuta serve almeno l\'IBAN o il numero TWINT')
  return errors.length ? { ok: false, error: errors[0], value } : { ok: true, value }
}

// Metodi offerti alla cassa: la carta se attiva, la ricevuta solo se c'è dove pagare
export function methodsFor(s) {
  const m = []
  if (s?.stripe) m.push('STRIPE')
  if (s?.manual && (s.iban || s.twint)) m.push('MANUAL')
  return m
}
