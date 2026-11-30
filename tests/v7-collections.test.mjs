// Offline (V7): indirizzo degli eventi, URL della mappa incorporata, rilevamento della trasparenza delle foto
import test from 'node:test'
import assert from 'node:assert/strict'
import { KINDS, normalize, toForm, toBody, mapsEmbedUrl, hasAlpha } from '../src/lib/collections.mjs'

test('evento: indirizzo facoltativo, max 200 caratteri, vuoto = null', () => {
  assert.ok(KINDS.event.fields.some(f => f.k === 'address' && f.type === 'text' && f.len === 200 && !f.required))
  const base = { title: 'Concerto', date: '2027-01-10T19:00:00.000Z' }
  assert.equal(normalize('event', base).data.address, null)
  assert.equal(normalize('event', { ...base, address: '  Via Soldino 9, 6900 Lugano ' }).data.address, 'Via Soldino 9, 6900 Lugano')
  assert.match(normalize('event', { ...base, address: 'x'.repeat(201) }).error, /200/)
  const f = toForm('event', { ...base, address: 'Via Soldino 9' })
  assert.equal(f.address, 'Via Soldino 9')
  assert.equal(normalize('event', toBody('event', f)).data.address, 'Via Soldino 9')
})

test('mappa incorporata: solo www.google.com, indirizzo codificato, vuoto = null', () => {
  assert.equal(mapsEmbedUrl('Via Soldino 9, 6900 Lugano'), 'https://www.google.com/maps?q=Via%20Soldino%209%2C%206900%20Lugano&output=embed')
  assert.equal(mapsEmbedUrl('a&output=x"><script>'), 'https://www.google.com/maps?q=a%26output%3Dx%22%3E%3Cscript%3E&output=embed')
  for (const v of [null, undefined, '', '   ']) assert.equal(mapsEmbedUrl(v), null)
})

test('trasparenza: basta un pixel con alfa < 255', () => {
  assert.equal(hasAlpha(new Uint8ClampedArray([1, 2, 3, 255, 4, 5, 6, 255])), false)
  assert.equal(hasAlpha(new Uint8ClampedArray([1, 2, 3, 255, 4, 5, 6, 254])), true)
  assert.equal(hasAlpha(new Uint8ClampedArray([0, 0, 0, 0])), true)
  assert.equal(hasAlpha(new Uint8ClampedArray(0)), false)
})
