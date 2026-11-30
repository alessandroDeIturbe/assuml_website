// Offline: quote sostenitore e testo del pop-up (validazione, valori di ripiego dai dizionari, lingua)
import test from 'node:test'
import assert from 'node:assert/strict'
import { normalizeSupport, supportView, supportDefaults, DEFAULT_TIERS, SUPPORT_EMAIL, MAX_TIERS } from '../src/lib/sostienici.mjs'

const t = (k) => `T:${k}`

test('normalizeSupport: nome obbligatorio, importo intero, limiti, email senza parametri', () => {
  const r = normalizeSupport({ tiers: [{ name: ' Base ', amount: 50, desc: 'Credits', name_en: 'Basic' }], howTo: ' Scrivici ', email: 'soci@assuml.ch' })
  assert.equal(r.ok, true)
  assert.deepEqual(r.value.tiers, [{ name: 'Base', name_en: 'Basic', amount: 50, desc: 'Credits', desc_en: '' }])
  assert.equal(r.value.howTo, 'Scrivici')
  assert.equal(normalizeSupport({ tiers: [{ name: '', amount: 5 }] }).ok, false)
  assert.equal(normalizeSupport({ tiers: [{ name: 'A', amount: 1.5 }] }).ok, false)
  assert.equal(normalizeSupport({ tiers: [{ name: 'A', amount: 0 }] }).ok, false)
  assert.equal(normalizeSupport({ tiers: Array.from({ length: MAX_TIERS + 1 }, () => ({ name: 'A', amount: 1 })) }).ok, false)
  assert.equal(normalizeSupport({ email: 'a@b.ch?bcc=x@y.ch' }).ok, false)
  assert.equal(normalizeSupport({ howTo: 'x'.repeat(3001) }).ok, false)
  assert.deepEqual(normalizeSupport(null).value, { tiers: [], howTo: '', howTo_en: '', email: '' })
})

test('supportView: senza riga salvata usa i dizionari; con riga salvata usa il DB e la lingua', () => {
  const d = supportView(undefined, 'it', t)
  assert.equal(d.tiers.length, DEFAULT_TIERS.length)
  assert.deepEqual(d.tiers[0], { name: 'T:sostienici.tierBase', amount: 50, desc: 'T:sostienici.tierBaseDesc' })
  assert.equal(d.howTo, 'T:sostienici.howToDefault')
  assert.equal(d.email, SUPPORT_EMAIL)
  const c = { tiers: [{ name: 'Amico', name_en: 'Friend', amount: 30, desc: 'Grazie' }], howTo: 'Bonifico', howTo_en: '', email: 'soci@assuml.ch' }
  assert.deepEqual(supportView(c, 'en', t), { tiers: [{ name: 'Friend', amount: 30, desc: 'Grazie' }], howTo: 'Bonifico', email: 'soci@assuml.ch' })
  assert.equal(supportView({ tiers: [{ name: 'Rotta', amount: 'x' }] }, 'it', t).tiers.length, DEFAULT_TIERS.length)
})

test('supportDefaults: il contenuto iniziale dell\'editor passa la validazione', () => {
  const it = { tierBase: 'Base', tierBaseDesc: 'a', tierPlus: 'Plus', tierPlusDesc: 'b', tierInst: 'Ist', tierInstDesc: 'c', howToDefault: 'Scrivici' }
  const en = { tierBase: 'Basic', tierBaseDesc: 'a', tierPlus: 'Plus', tierPlusDesc: 'b', tierInst: 'Inst', tierInstDesc: 'c', howToDefault: 'Write' }
  const r = normalizeSupport(supportDefaults(it, en))
  assert.equal(r.ok, true)
  assert.deepEqual(r.value.tiers.map(x => [x.name, x.name_en, x.amount]), [['Base', 'Basic', 50], ['Plus', 'Plus', 150], ['Ist', 'Inst', 500]])
})
