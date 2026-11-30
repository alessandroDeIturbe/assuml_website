// Offline: regole di retention a 30 giorni (funzioni pure di deploy/retention.mjs). Nessun I/O, nessuna cancellazione.
import test from 'node:test'
import assert from 'node:assert/strict'
import { planReceipts, planFiles } from '../deploy/retention.mjs'

const DAY = 86400e3, now = Date.UTC(2026, 11, 28)
const ago = (d) => new Date(now - d * DAY).toISOString()

test('ricevute: recenti tenute, vecchie verificate o orfane cancellate, vecchie in attesa solo segnalate', () => {
  const objs = [
    { Key: 'r/nuova', LastModified: ago(5) },
    { Key: 'r/limite-29', LastModified: ago(29.9) },
    { Key: 'r/vecchia-attiva', LastModified: ago(31) },
    { Key: 'r/vecchia-orfana', LastModified: ago(90) },
    { Key: 'r/vecchia-attesa', LastModified: ago(45) },
  ]
  const st = new Map([['r/vecchia-attiva', 'ACTIVE'], ['r/vecchia-attesa', 'PENDING_APPROVAL']])
  const p = planReceipts(objs, st, now)
  assert.deepEqual(p.keep.sort(), ['r/limite-29', 'r/nuova'])
  assert.deepEqual(p.del.sort(), ['r/vecchia-attiva', 'r/vecchia-orfana'])
  assert.deepEqual(p.warn, ['r/vecchia-attesa'])
})

test('ricevute: nessun oggetto = nessuna azione', () => {
  assert.deepEqual(planReceipts([], new Map(), now), { del: [], keep: [], warn: [] })
})

test('ricevute shop (V8): da verificare segnalata; pagata, rifiutata, ritirata, annullata e orfana vecchie cancellate', () => {
  const objs = [
    { Key: 's/da-verificare', LastModified: ago(40) },
    { Key: 's/pagata', LastModified: ago(40) },
    { Key: 's/rifiutata', LastModified: ago(35) },
    { Key: 's/ritirata', LastModified: ago(60) },
    { Key: 's/annullata', LastModified: ago(31) },
    { Key: 's/orfana', LastModified: ago(90) },
    { Key: 's/nuova', LastModified: ago(1) },
  ]
  const st = new Map([['s/da-verificare', 'RECEIPT_SUBMITTED'], ['s/pagata', 'PAID'], ['s/rifiutata', 'PENDING_PAYMENT'], ['s/ritirata', 'PICKED_UP'], ['s/annullata', 'CANCELLED']])
  const p = planReceipts(objs, st, now)
  assert.deepEqual(p.warn, ['s/da-verificare'])
  assert.deepEqual(p.del.sort(), ['s/annullata', 's/orfana', 's/pagata', 's/rifiutata', 's/ritirata'])
  assert.deepEqual(p.keep, ['s/nuova'])
})

test('ricevute appunti rifiutate (V7): acquisto tornato PENDING_RECEIPT, la vecchia ricevuta si cancella dopo 30 giorni', () => {
  const p = planReceipts([{ Key: 'r/rifiutata', LastModified: ago(31) }, { Key: 'r/rifiutata-recente', LastModified: ago(3) }], new Map([['r/rifiutata', 'PENDING_RECEIPT'], ['r/rifiutata-recente', 'PENDING_RECEIPT']]), now)
  assert.deepEqual(p, { del: ['r/rifiutata'], keep: ['r/rifiutata-recente'], warn: [] })
})

test('backup: oltre 30 giorni cancellati ma i 3 più recenti restano SEMPRE, anche se vecchi', () => {
  const f = [100, 80, 60, 40, 3].map((d) => ({ name: `b${d}`, mtimeMs: now - d * DAY }))
  assert.deepEqual(planFiles(f, now, 30, 3).sort(), ['b100', 'b80'])
  const tuttiVecchi = [200, 150, 100].map((d) => ({ name: `v${d}`, mtimeMs: now - d * DAY }))
  assert.deepEqual(planFiles(tuttiVecchi, now, 30, 3), [], 'con solo 3 backup, anche tutti vecchi, non si cancella nulla')
})

test('log ruotati: oltre 30 giorni cancellati, nessuna riserva', () => {
  const f = [{ name: 'blue.log.1', mtimeMs: now - 40 * DAY }, { name: 'blue.log.2', mtimeMs: now - 10 * DAY }]
  assert.deepEqual(planFiles(f, now, 30), ['blue.log.1'])
})
