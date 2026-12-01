// Verifica delle ricevute P2P da parte dell'admin: validazione del corpo e aggiornamento condizionale (puro, testato offline)
export const RECEIPT_PREFIX = 'payment-receipts/'
export const REJECT_REASONS = ['Importo diverso dal prezzo', 'Pagamento non intestato al venditore', 'Ricevuta illeggibile', 'Non è una ricevuta di pagamento']

// corpo della PATCH -> { action, key, reason } oppure { error, status }. Senza action vale approve (compatibile con la coda di prima).
export function parseReview(body) {
  const action = body?.action ?? 'approve'
  if (action !== 'approve' && action !== 'reject') return { error: 'Azione non valida', status: 422 }
  const key = body?.expectedReceiptKey
  if (typeof key !== 'string' || !key.startsWith(RECEIPT_PREFIX) || key.length > 512) return { error: 'Ricevuta esaminata obbligatoria', status: 400 }
  if (action === 'approve') return { action, key, reason: null }
  const reason = typeof body.reason === 'string' ? body.reason.trim() : ''
  if (reason.length < 3 || reason.length > 300) return { error: 'Scrivi il motivo (da 3 a 300 caratteri): lo vede il compratore', status: 422 }
  return { action, key, reason }
}

// Solo da PENDING_APPROVAL e con la ricevuta esaminata: un acquisto ACTIVE o una ricevuta sostituita non combaciano mai (409).
// Il rifiuto riporta a PENDING_RECEIPT: POST /api/notes/[id]/pay accetta di nuovo una ricevuta. La chiave resta: la cancella la retention.
export function reviewUpdate(id, { action, key, reason }, now) {
  const where = { id, purchaseStatus: 'PENDING_APPROVAL', receiptKey: key }
  const data = action === 'approve'
    ? { purchaseStatus: 'ACTIVE', rejectReason: null, rejectedAt: null }
    : { purchaseStatus: 'PENDING_RECEIPT', rejectReason: reason, rejectedAt: now }
  return { where, data }
}
