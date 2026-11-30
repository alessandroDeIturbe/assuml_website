// Offline: rifiuto e sblocco delle ricevute P2P (motivo obbligatorio, ricevuta esaminata, un acquisto ACTIVE non retrocede mai)
import test from 'node:test'
import assert from 'node:assert/strict'
import { parseReview, reviewUpdate, REJECT_REASONS } from '../src/lib/purchases.mjs'

const KEY = 'payment-receipts/u1/n1_abc.pdf'

test('senza action vale lo sblocco (coda di prima)', () => {
  assert.deepEqual(parseReview({ expectedReceiptKey: KEY }), { action: 'approve', key: KEY, reason: null })
})

test('chiave della ricevuta esaminata obbligatoria e nel prefisso giusto', () => {
  for (const b of [null, {}, { expectedReceiptKey: 'shop-receipts/x.pdf' }, { expectedReceiptKey: 42 }, { expectedReceiptKey: 'payment-receipts/' + 'x'.repeat(600) }, { action: 'reject', reason: 'Importo errato' }])
    assert.equal(parseReview(b).status, 400)
})

test('azione sconosciuta: 422', () => {
  assert.equal(parseReview({ action: 'delete', expectedReceiptKey: KEY }).status, 422)
  assert.equal(parseReview({ action: '', expectedReceiptKey: KEY }).status, 422)
})

test('rifiuto: motivo da 3 a 300 caratteri, spazi tolti', () => {
  for (const reason of [undefined, '', '  ab  ', 'x'.repeat(301), 7]) assert.equal(parseReview({ action: 'reject', expectedReceiptKey: KEY, reason }).status, 422)
  assert.deepEqual(parseReview({ action: 'reject', expectedReceiptKey: KEY, reason: '  Importo errato ' }), { action: 'reject', key: KEY, reason: 'Importo errato' })
  for (const r of REJECT_REASONS) assert.equal(parseReview({ action: 'reject', expectedReceiptKey: KEY, reason: r }).action, 'reject')
})

test('transizioni: solo da PENDING_APPROVAL con la stessa ricevuta; ACTIVE non è mai una sorgente', () => {
  const now = new Date('2026-12-01T10:00:00Z')
  const ok = reviewUpdate('p1', { action: 'approve', key: KEY, reason: null }, now)
  assert.deepEqual(ok.where, { id: 'p1', purchaseStatus: 'PENDING_APPROVAL', receiptKey: KEY })
  assert.deepEqual(ok.data, { purchaseStatus: 'ACTIVE', rejectReason: null, rejectedAt: null })
  const no = reviewUpdate('p1', { action: 'reject', key: KEY, reason: 'Ricevuta illeggibile' }, now)
  assert.deepEqual(no.where, ok.where)
  assert.deepEqual(no.data, { purchaseStatus: 'PENDING_RECEIPT', rejectReason: 'Ricevuta illeggibile', rejectedAt: now })
  assert.equal('receiptKey' in no.data, false)
})
