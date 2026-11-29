import { test } from 'node:test'
import assert from 'node:assert/strict'
import { statutoKey, cleanPdfName, parseStatuto, currentVersion, addVersion, setCurrent, versionStamp, MAX_STATUTO_BYTES } from '../src/lib/statuto.mjs'

const sha = 'ab'.repeat(32)
const v = (key, extra = {}) => ({ key, name: 'statuto.pdf', size: 10, sha256: sha, uploadedAt: '2026-11-29T12:00:00.000Z', uploadedBy: 'admin@assuml.test', ...extra })

test('statutoKey: timestamp UTC e prime 8 cifre dello SHA-256', () => {
  assert.equal(statutoKey(new Date('2026-11-29T12:34:56.789Z'), sha), 'statuto/20261129T123456Z-abababab.pdf')
  assert.equal(MAX_STATUTO_BYTES, 10485760)
})

test('cleanPdfName: percorso, caratteri pericolosi ed estensione', () => {
  assert.equal(cleanPdfName('Statuto%202026.PDF'), 'Statuto 2026.pdf')
  assert.equal(cleanPdfName('C:\\fake\\..\\stat"uto<>.pdf'), 'statuto.pdf')
  assert.equal(cleanPdfName(''), 'statuto.pdf')
  assert.equal(cleanPdfName('%E0%A4%A'), '%E0%A4%A.pdf')
  assert.ok(cleanPdfName('x'.repeat(300)).length <= 104)
})

test('parseStatuto: scarta versioni non valide e puntatori orfani', () => {
  const k = 'statuto/20261129T120000Z-abababab.pdf'
  assert.deepEqual(parseStatuto(null), { current: null, versions: [] })
  const s = parseStatuto({ current: k, versions: [v(k), v('notes/x.pdf'), { key: k }] })
  assert.equal(s.versions.length, 1)
  assert.equal(s.current, k)
  assert.equal(parseStatuto({ current: 'statuto/altro.pdf', versions: [v(k)] }).current, null)
})

test('addVersion e setCurrent: nessuna versione si perde', () => {
  const k1 = 'statuto/20261129T120000Z-abababab.pdf', k2 = 'statuto/20261130T120000Z-cdcdcdcd.pdf'
  let s = addVersion(parseStatuto({}), v(k1))
  s = addVersion(s, v(k2))
  assert.equal(s.current, k2)
  assert.deepEqual(s.versions.map(x => x.key), [k2, k1])
  assert.equal(setCurrent(s, k1).current, k1)
  assert.equal(setCurrent(s, k1).versions.length, 2)
  assert.equal(setCurrent(s, 'statuto/x.pdf'), null)
  assert.equal(currentVersion(s).key, k2)
})

test('versionStamp', () => {
  assert.equal(versionStamp(null), '')
  assert.equal(versionStamp({ updatedAt: new Date('2026-11-29T12:00:00Z') }), '2026-11-29T12:00:00.000Z')
})
