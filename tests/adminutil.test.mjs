import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ageLabel, isLate, LATE_HOURS, formatMoney, formatSize, shortEtag, plural, mimeFromKey, matches } from '../src/lib/adminutil.mjs'

const now = new Date('2026-11-29T12:00:00Z').getTime()
const H = 3600000
const ago = (ms) => new Date(now - ms)

test('ageLabel: minuti, ore, giorni', () => {
  assert.equal(ageLabel(ago(10000), now), 'adesso')
  assert.equal(ageLabel(ago(60000), now), '1 minuto fa')
  assert.equal(ageLabel(ago(5 * 60000), now), '5 minuti fa')
  assert.equal(ageLabel(ago(H), now), '1 ora fa')
  assert.equal(ageLabel(ago(5 * H), now), '5 ore fa')
  assert.equal(ageLabel(ago(24 * H), now), '1 giorno fa')
  assert.equal(ageLabel(ago(3 * 24 * H), now), '3 giorni fa')
  assert.equal(ageLabel(new Date(now + H), now), 'adesso')
})

test('isLate: soglia di 48 ore', () => {
  assert.equal(LATE_HOURS, 48)
  assert.equal(isLate(ago(47 * H), now), false)
  assert.equal(isLate(ago(49 * H), now), true)
  assert.equal(isLate(null, now), false)
})

test('formatMoney e formatSize', () => {
  assert.equal(formatMoney(0, 'CHF'), 'Gratuito')
  assert.equal(formatMoney(12, 'CHF'), 'CHF 12.00')
  assert.equal(formatMoney('x', 'CHF'), '—')
  assert.equal(formatSize(2048), '2.0 KB')
  assert.equal(formatSize(2.5 * 1048576), '2.5 MB')
  assert.equal(formatSize(null), '')
})

test('shortEtag, plural, mimeFromKey, matches', () => {
  assert.equal(shortEtag('"a1b2c3d4e5f6"'), 'a1b2c3d4')
  assert.equal(plural(1, 'avviso', 'avvisi'), '1 avviso')
  assert.equal(plural(3, 'avviso', 'avvisi'), '3 avvisi')
  assert.equal(mimeFromKey('payment-receipts/u/n_abc.PNG'), 'image/png')
  assert.equal(mimeFromKey('payment-receipts/u/n_abc.pdf'), 'application/pdf')
  assert.equal(mimeFromKey('payment-receipts/u/n_abc.svg'), null)
  assert.equal(mimeFromKey('senza-estensione'), null)
  assert.equal(matches('', 'qualsiasi'), true)
  assert.equal(matches('arm', 'Armonia II', null), true)
  assert.equal(matches('zzz', 'Armonia II'), false)
})
