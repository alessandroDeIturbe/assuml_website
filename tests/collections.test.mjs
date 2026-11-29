// Offline: schema delle voci admin, chiavi delle immagini, prezzi, conversioni del modulo
import test from 'node:test'
import assert from 'node:assert/strict'
import { KINDS, normalize, toForm, toBody, toCents, fromCents, formatChf, toLocalInput, imageUrl, imageKey, isImageKey, initials, IMG_NAME_RE } from '../src/lib/collections.mjs'

const SHA = 'a'.repeat(64)
const IMG = `img/${SHA}.jpg`

test('chiavi immagine: solo img/<sha256>.<ext>', () => {
  assert.equal(imageKey(SHA, 'png'), `img/${SHA}.png`)
  assert.equal(isImageKey(IMG), true)
  for (const bad of [`img/${SHA}.svg`, `img/${SHA.slice(1)}.jpg`, `payment-receipts/${SHA}.jpg`, `img/../${SHA}.jpg`, `IMG/${SHA}.jpg`, `img/${SHA}.jpg/x`, 'https://x.ch/a.jpg', null, 42])
    assert.equal(isImageKey(bad), false, String(bad))
  assert.equal(imageUrl(IMG), `/api/img/${SHA}.jpg`)
  assert.equal(imageUrl('javascript:alert(1)'), null)
  assert.equal(IMG_NAME_RE.test(`${SHA}.webp`), true)
  assert.equal(IMG_NAME_RE.test(`../${SHA}.webp`), false)
})

test('iniziali e prezzi', () => {
  assert.equal(initials('maria  rossi bianchi'), 'MR')
  assert.equal(initials('Élodie'), 'É')
  assert.equal(initials('  '), '?')
  assert.equal(toCents('45'), 4500)
  assert.equal(toCents('45,5'), 4550)
  assert.equal(toCents('0.05'), 5)
  for (const bad of ['', '-1', '1.234', 'abc', '100000', null]) assert.equal(toCents(bad), null, String(bad))
  assert.equal(fromCents(4550), '45.50')
  assert.equal(formatChf(600), 'CHF 6.00')
})

test('normalize: campi obbligatori, limiti, fallback e campi estranei', () => {
  const ok = normalize('event', { title: '  Concerto ', date: '2027-01-10T19:00:00.000Z', tipo: '', images: [IMG, IMG], extra: 'x', active: false })
  assert.equal(ok.ok, true)
  assert.equal(ok.data.title, 'Concerto')
  assert.equal(ok.data.tipo, 'Evento')
  assert.equal(ok.data.luogo, null)
  assert.deepEqual(ok.data.images, [IMG])
  assert.equal(ok.data.active, false)
  assert.equal(ok.data.extra, undefined)
  assert.ok(ok.data.date instanceof Date)
  assert.match(normalize('event', { date: '2027-01-10' }).error, /Titolo/)
  assert.match(normalize('event', { title: 'x', date: 'ieri' }).error, /data/)
  assert.match(normalize('event', { title: 'x'.repeat(201), date: '2027-01-10' }).error, /200/)
  assert.match(normalize('event', { title: 'x', date: '2027-01-10', images: ['https://evil.ch/a.jpg'] }).error, /immagini/)
  assert.match(normalize('event', { title: 'x', date: '2027-01-10', images: Array.from({ length: 7 }, (_, i) => `img/${String(i).repeat(64)}.jpg`) }).error, /6/)
  assert.equal(normalize('nessuno', {}).ok, false)
  assert.equal(normalize('event', null).ok, false)
})

test('normalize: comitato, shop, url ed email', () => {
  const m = normalize('member', { name: 'Ada', role: 'Presidente', email: '', order: 2, photoKey: IMG })
  assert.equal(m.ok, true)
  assert.equal(m.data.email, null)
  assert.equal(m.data.photoKey, IMG)
  assert.equal(m.data.active, true)
  assert.match(normalize('member', { name: 'Ada', role: 'P', photoKey: '/etc/passwd' }).error, /immagine/)
  assert.match(normalize('member', { name: 'Ada', role: 'P', email: 'non-una-mail' }).error, /Email/)
  assert.match(normalize('member', { name: 'Ada', role: 'P', order: 1.5 }).error, /intero/)
  const s = normalize('shop', { name: 'Felpa', priceCents: 4500, orderUrl: 'https://forms.example/x' })
  assert.equal(s.ok, true)
  assert.equal(s.data.published, false)
  assert.equal(s.data.soldOut, false)
  assert.match(normalize('shop', { name: 'Felpa', priceCents: null }).error, /importo/)
  assert.match(normalize('shop', { name: 'Felpa', priceCents: 45.5 }).error, /importo/)
  assert.match(normalize('shop', { name: 'Felpa', priceCents: 100, orderUrl: 'javascript:alert(1)' }).error, /http/)
})

test('toForm e toBody: andata e ritorno', () => {
  const row = { id: 'x', title: 'T', date: new Date('2027-01-10T19:30:00.000Z'), tipo: 'Concerto', images: [IMG], active: true }
  const f = toForm('event', row)
  assert.equal(f.date, toLocalInput(row.date))
  assert.equal(f.luogo, '')
  const b = toBody('event', f)
  assert.equal(new Date(b.date).getTime(), row.date.getTime())
  assert.equal(normalize('event', b).ok, true)
  assert.equal(toForm('event', {}).tipo, 'Evento')
  assert.equal(toForm('shop', { priceCents: 4550 }).priceCents, '45.50')
  assert.equal(toBody('shop', { ...toForm('shop', {}), priceCents: '12,5' }).priceCents, 1250)
  assert.equal(toBody('guida', { ...toForm('guida', {}), order: '3' }).order, 3)
  assert.equal(toBody('event', { ...toForm('event', {}), date: 'xx' }).date, '')
  for (const k of Object.keys(KINDS)) assert.equal(typeof KINDS[k].api, 'string')
})

test('email del comitato: niente parametri mailto', () => {
  const base = { name: 'Maria Rossi', role: 'Presidente' }
  assert.equal(normalize('member', { ...base, email: 'a@b.ch?bcc=x@y.ch' }).ok, false)
  assert.equal(normalize('member', { ...base, email: 'maria.rossi@conservatorio.ch' }).ok, true)
})
