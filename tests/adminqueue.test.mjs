import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DEFAULT_FILTERS, pickNote, pickReceipt, filterQueue, authorCounts, activeFilterCount, quickSelect, groupSummary, readCapped, receiptGroupSummary } from '../src/lib/adminutil.mjs'

const now = new Date('2026-11-29T12:00:00Z').getTime()
const H = 3600000
const note = (id, title, email, price, hoursAgo) => ({ id, title, price, currency: 'CHF', createdAt: new Date(now - hoursAgo * H), author: { name: email.split('@')[0], email } })
const notes = [
  note('a', 'Armonia I', 'anna@x.ch', 0, 200),
  note('b', 'Contrappunto', 'bruno@x.ch', 12, 50),
  note('c', 'Armonia II', 'anna@x.ch', 5, 0.02),
  note('d', 'Storia', 'carla@x.ch', 0, 30),
]
const f = (o) => ({ ...DEFAULT_FILTERS, ...o })
const ids = (rows) => rows.map(r => r.id)

test('filterQueue: ricerca su titolo, autore ed email', () => {
  assert.deepEqual(ids(filterQueue(notes, f({ q: 'armonia' }), now, pickNote)), ['a', 'c'])
  assert.deepEqual(ids(filterQueue(notes, f({ q: 'BRUNO@' }), now, pickNote)), ['b'])
})

test('filterQueue: prezzo ed età', () => {
  assert.deepEqual(ids(filterQueue(notes, f({ price: 'free' }), now, pickNote)), ['a', 'd'])
  assert.deepEqual(ids(filterQueue(notes, f({ price: 'paid' }), now, pickNote)), ['b', 'c'])
  assert.deepEqual(ids(filterQueue(notes, f({ age: '48h' }), now, pickNote)), ['a', 'b'])
  assert.deepEqual(ids(filterQueue(notes, f({ age: '7d' }), now, pickNote)), ['a'])
  assert.deepEqual(ids(filterQueue(notes, f({ age: 'today' }), now, pickNote)), ['c'])
})

test('filterQueue: autore e ordinamento, senza toccare l\'originale', () => {
  assert.deepEqual(ids(filterQueue(notes, f({ author: 'anna@x.ch' }), now, pickNote)), ['a', 'c'])
  assert.deepEqual(ids(filterQueue(notes, f({ sort: 'newest' }), now, pickNote)), ['c', 'd', 'b', 'a'])
  assert.deepEqual(ids(filterQueue(notes, f({ sort: 'price' }), now, pickNote)), ['b', 'c', 'a', 'd'])
  assert.deepEqual(ids(notes), ['a', 'b', 'c', 'd'])
})

test('authorCounts e activeFilterCount', () => {
  assert.deepEqual(authorCounts(notes, pickNote).map(a => [a.key, a.n]), [['anna@x.ch', 2], ['bruno@x.ch', 1], ['carla@x.ch', 1]])
  assert.equal(activeFilterCount(DEFAULT_FILTERS), 0)
  assert.equal(activeFilterCount(f({ price: 'free', author: 'x', sort: 'newest' })), 2)
})

test('quickSelect: selezioni rapide sulle righe visibili', () => {
  const vis = filterQueue(notes, DEFAULT_FILTERS, now, pickNote)
  assert.deepEqual(quickSelect('all', vis, {}, now, pickNote), ['a', 'b', 'd', 'c'])
  assert.deepEqual(quickSelect('none', vis, { a: true }, now, pickNote), [])
  assert.deepEqual(quickSelect('invert', vis, { a: true, c: true }, now, pickNote), ['b', 'd'])
  assert.deepEqual(quickSelect('free', vis, {}, now, pickNote), ['a', 'd'])
  assert.deepEqual(quickSelect('old7', vis, {}, now, pickNote), ['a'])
  assert.deepEqual(quickSelect('author', vis, {}, now, pickNote, 'anna@x.ch'), ['a', 'c'])
  assert.deepEqual(quickSelect('author', vis, {}, now, pickNote, ''), [])
})

test('pickReceipt: cerca anche il venditore; il filtro autore usa l\'acquirente', () => {
  const r = { id: 'p1', amountPaid: 5, purchasedAt: new Date(now), user: { name: 'Dario', email: 'dario@x.ch' }, note: { title: 'Armonia', author: { name: 'Anna', email: 'anna@x.ch' } } }
  assert.deepEqual(ids(filterQueue([r], f({ q: 'anna@' }), now, pickReceipt)), ['p1'])
  assert.equal(pickReceipt(r).authorKey, 'dario@x.ch')
})

test('groupSummary: riepilogo per esito', () => {
  assert.deepEqual(groupSummary({ ok: 3, gone: 0, changed: 0, net: 0, error: 0 }, 'approve'), { type: 'ok', msg: 'Approvati 3 su 3.' })
  const s = groupSummary({ ok: 2, gone: 1, changed: 1, net: 1, error: 0 }, 'reject')
  assert.equal(s.type, 'error')
  assert.match(s.msg, /^Rifiutati 2 su 5/)
  assert.match(s.msg, /già moderati da un altro admin: 1/)
  assert.match(s.msg, /file cambiato o assente: 1/)
  assert.match(s.msg, /errore di rete: 1/)
})

test('readCapped: legge fino al limite e si ferma oltre', async () => {
  const stream = (...parts) => new Blob(parts).stream()
  assert.equal((await readCapped(stream('abc', 'de'), 5)).byteLength, 5)
  assert.equal(await readCapped(stream('abc', 'def'), 5), null)
  assert.equal((await readCapped(null, 5)).byteLength, 0)
})

test('receiptGroupSummary: esito di ogni sblocco del gruppo', () => {
  assert.deepEqual(receiptGroupSummary({ ok: 3, gone: 0, net: 0, error: 0 }), { type: 'ok', msg: 'Sbloccati 3 su 3.' })
  const s = receiptGroupSummary({ ok: 1, gone: 1, net: 1, error: 1 })
  assert.equal(s.type, 'error')
  assert.match(s.msg, /^Sbloccati 1 su 4 · già gestiti o con ricevuta sostituita: 1/)
  assert.match(s.msg, /errore di rete: 1/)
})

test('quickSelect sulle ricevute: stesso acquirente e più vecchie di 7 giorni', () => {
  const r = (id, email, hoursAgo) => ({ id, amountPaid: 5, purchasedAt: new Date(now - hoursAgo * H), user: { email }, note: { title: 'N' } })
  const vis = [r('p1', 'a@x.ch', 200), r('p2', 'b@x.ch', 1), r('p3', 'a@x.ch', 2)]
  assert.deepEqual(quickSelect('author', vis, {}, now, pickReceipt, 'a@x.ch'), ['p1', 'p3'])
  assert.deepEqual(quickSelect('old7', vis, {}, now, pickReceipt), ['p1'])
})
