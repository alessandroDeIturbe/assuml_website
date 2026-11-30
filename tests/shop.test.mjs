// Offline: carrello, prezzi dal DB, transizioni degli ordini, IBAN e impostazioni dello shop
import test from 'node:test'
import assert from 'node:assert/strict'
import { parseCart, priceCart, canDo, payReference, shopReceiptKey, isIban, formatIban, normalizeShopSettings, methodsFor, MAX_QTY, MAX_LINES } from '../src/lib/shop.mjs'

const item = (o = {}) => ({ id: 'i1', name: 'Felpa', priceCents: 4500, active: true, published: true, soldOut: false, stock: null, variants: [], ...o })
const one = (o = {}) => [{ itemId: 'i1', variant: '', qty: 1, ...o }]

test('parseCart: forma, limiti, righe uguali sommate, prezzi del browser ignorati', () => {
  assert.equal(parseCart([]).ok, false)
  assert.equal(parseCart('x').ok, false)
  assert.equal(parseCart([{ itemId: '../x', qty: 1 }]).ok, false)
  assert.equal(parseCart([{ itemId: 'i1', qty: 0 }]).ok, false)
  assert.equal(parseCart([{ itemId: 'i1', qty: 1.5 }]).ok, false)
  assert.equal(parseCart([{ itemId: 'i1', qty: MAX_QTY + 1 }]).ok, false)
  assert.equal(parseCart([{ itemId: 'i1', qty: 6 }, { itemId: 'i1', qty: 5 }]).ok, false)
  assert.equal(parseCart([{ itemId: 'i1', variant: 'x'.repeat(21), qty: 1 }]).ok, false)
  assert.deepEqual(parseCart([{ itemId: 'i1', variant: ' M ', qty: 2, priceCents: 1 }, { itemId: 'i1', variant: 'M', qty: 3 }]), { ok: true, cart: [{ itemId: 'i1', variant: 'M', qty: 5 }] })
  assert.equal(parseCart(Array.from({ length: MAX_LINES + 1 }, (_, i) => ({ itemId: `i${i}`, qty: 1 }))).ok, false)
})

test('priceCart: nome e prezzo dal DB, disponibilità, varianti, pezzi da scalare', () => {
  const r = priceCart(one({ qty: 2 }), [item()])
  assert.equal(r.ok, true)
  assert.equal(r.totalCents, 9000)
  assert.deepEqual(r.lines, [{ itemId: 'i1', name: 'Felpa', variant: null, qty: 2, unitCents: 4500 }])
  assert.deepEqual(r.need, [{ itemId: 'i1', qty: 2 }])
  assert.equal(priceCart([{ itemId: 'nope', variant: '', qty: 1 }], [item()]).ok, false)
  for (const bad of [{ active: false }, { published: false }, { soldOut: true }, { stock: 0 }, { priceCents: 0 }]) assert.equal(priceCart(one(), [item(bad)]).ok, false, JSON.stringify(bad))
  assert.match(priceCart(one({ qty: 3 }), [item({ stock: 2 })]).error, /solo 2/)
  const v = item({ variants: ['S', 'M'] })
  assert.equal(priceCart(one(), [v]).ok, false)
  assert.equal(priceCart(one({ variant: 'XL' }), [v]).ok, false)
  assert.equal(priceCart(one({ variant: 'M' }), [item()]).ok, false)
  const two = priceCart([{ itemId: 'i1', variant: 'S', qty: 1 }, { itemId: 'i1', variant: 'M', qty: 2 }], [item({ variants: ['S', 'M'], stock: 3 })])
  assert.equal(two.ok, true)
  assert.deepEqual(two.need, [{ itemId: 'i1', qty: 3 }])
  assert.equal(two.lines[1].variant, 'M')
  assert.equal(priceCart(one({ qty: 10 }), [item({ priceCents: 100000 })]).ok, false)
})

test('transizioni: pagato non torna indietro, metodo giusto per ogni azione', () => {
  const o = (status, method = 'MANUAL') => ({ status, method })
  assert.equal(canDo('receipt', o('PENDING_PAYMENT')), true)
  assert.equal(canDo('receipt', o('PENDING_PAYMENT', 'STRIPE')), false)
  assert.equal(canDo('confirm', o('RECEIPT_SUBMITTED')), true)
  assert.equal(canDo('confirm', o('PENDING_PAYMENT')), false)
  assert.equal(canDo('reject', o('RECEIPT_SUBMITTED')), true)
  assert.equal(canDo('paid', o('PENDING_PAYMENT', 'STRIPE')), true)
  assert.equal(canDo('paid', o('PENDING_PAYMENT')), false)
  assert.equal(canDo('pickup', o('PAID')), true)
  for (const a of ['cancel', 'reject', 'receipt', 'confirm', 'paid']) assert.equal(canDo(a, o('PAID')), false, a)
  for (const a of ['cancel', 'pickup', 'confirm']) assert.equal(canDo(a, o('PICKED_UP')), false, a)
  assert.equal(canDo('cancel', o('RECEIPT_SUBMITTED')), true)
  assert.equal(canDo('cancel', o('CANCELLED')), false)
  assert.equal(canDo('toString', o('PAID')), false)
  assert.equal(canDo('cancel', null), false)
})

test('causale, chiave della ricevuta, IBAN', () => {
  assert.equal(payReference('ckabcdefgh12345678'), 'ASSUML-12345678')
  assert.equal(shopReceiptKey('u1', 'o1', 'r1', 'pdf'), 'shop-receipts/u1/o1_r1.pdf')
  assert.equal(isIban('CH93 0076 2011 6238 5295 7'), true)
  assert.equal(isIban('CH93 0076 2011 6238 5295 8'), false)
  assert.equal(isIban('DE89 3704 0044 0532 0130 00'), false)
  assert.equal(isIban(''), false)
  assert.equal(formatIban('ch9300762011623852957'), 'CH93 0076 2011 6238 5295 7')
})

test('impostazioni: IBAN valido, almeno un recapito per la ricevuta, metodi offerti', () => {
  const ok = normalizeShopSettings({ beneficiary: ' ASSUML ', iban: 'ch9300762011623852957', pickup: 'Segreteria', stripe: true, manual: true })
  assert.equal(ok.ok, true)
  assert.equal(ok.value.iban, 'CH93 0076 2011 6238 5295 7')
  assert.equal(ok.value.beneficiary, 'ASSUML')
  assert.deepEqual(methodsFor(ok.value), ['STRIPE', 'MANUAL'])
  const bad = normalizeShopSettings({ iban: 'CH00 1234', manual: true })
  assert.equal(bad.ok, false)
  assert.equal(bad.value.iban, '')
  assert.equal(normalizeShopSettings({ manual: true }).ok, false)
  assert.equal(normalizeShopSettings({ manual: false, stripe: true }).ok, true)
  assert.deepEqual(methodsFor(normalizeShopSettings(undefined).value), ['STRIPE'])
  assert.deepEqual(methodsFor(normalizeShopSettings({ stripe: false, manual: true, twint: '+41 79 000 00 00' }).value), ['MANUAL'])
  assert.equal(normalizeShopSettings({ manual: false, pickup: 'x'.repeat(1001) }).ok, false)
})
