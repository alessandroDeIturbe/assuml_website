// Offline: validazione del riordino, valori di order, riordino di un elenco filtrato
import test from 'node:test'
import assert from 'node:assert/strict'
import { parseReorder, orderValues, mergeOrder, ORDERABLE } from '../src/lib/reorder.mjs'

test('parseReorder: solo tipi noti, id validi e non ripetuti', () => {
  assert.deepEqual(parseReorder({ kind: 'member', ids: ['a', 'b'] }), { ok: true, kind: 'member', model: 'committeeMember', ids: ['a', 'b'] })
  for (const kind of ['event', 'announcement', 'toString', '__proto__', undefined]) assert.equal(parseReorder({ kind, ids: ['a'] }).ok, false, String(kind))
  assert.equal(parseReorder({ kind: 'guida', ids: [] }).ok, false)
  assert.equal(parseReorder({ kind: 'guida', ids: 'a' }).ok, false)
  assert.equal(parseReorder({ kind: 'guida', ids: ['a', 'a'] }).ok, false)
  assert.equal(parseReorder({ kind: 'guida', ids: ['../x'] }).ok, false)
  assert.equal(parseReorder({ kind: 'guida', ids: [1] }).ok, false)
  assert.equal(parseReorder({ kind: 'shop', ids: Array.from({ length: 501 }, (_, i) => `x${i}`) }).ok, false)
  assert.equal(parseReorder({ kind: 'convention', ids: ['c1'] }).model, 'convention')
})

test('parseReorder progetti: slug validi, niente slug riservati, al massimo 99', () => {
  assert.equal(parseReorder({ kind: 'project', ids: ['cisiamo', 'coro'] }).ok, true)
  assert.equal(parseReorder({ kind: 'project', ids: ['statuto'] }).ok, false)
  assert.equal(parseReorder({ kind: 'project', ids: ['Coro'] }).ok, false)
  assert.equal(parseReorder({ kind: 'project', ids: Array.from({ length: 100 }, (_, i) => `p${i}`) }).ok, false)
  assert.equal(ORDERABLE.project, 'project')
})

test('orderValues e mergeOrder', () => {
  assert.deepEqual(orderValues(['a', 'b', 'c']), [{ id: 'a', order: 10 }, { id: 'b', order: 20 }, { id: 'c', order: 30 }])
  assert.deepEqual(mergeOrder(['a', 'h1', 'b', 'h2', 'c'], ['c', 'a', 'b']), ['c', 'h1', 'a', 'h2', 'b'])
  assert.deepEqual(mergeOrder(['a', 'b'], ['b', 'a']), ['b', 'a'])
})
