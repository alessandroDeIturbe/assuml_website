// Offline: salvataggio delle impostazioni in una riga Project riservata (ruolo, tetto, validazione, versione, creazione)
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { readCapped } from '../src/lib/adminutil.mjs'
import { versionStamp } from '../src/lib/statuto.mjs'
import { normalizeSupport, SUPPORT_SLUG } from '../src/lib/sostienici.mjs'
import { normalizeShopSettings, SHOP_SLUG } from '../src/lib/shop.mjs'

const NextResponse = { json: (body, options = {}) => ({ body, status: options.status ?? 200 }) }
const AT = new Date('2026-11-30T10:00:00.000Z')

async function load({ admin = true, row = null } = {}) {
  const calls = []
  const tx = {
    $executeRaw: async (...a) => { calls.push(['lock', a[1]]) },
    project: {
      findUnique: async ({ where }) => (row ? { slug: where.slug, content: {}, updatedAt: AT } : null),
      update: async ({ where, data }) => { calls.push(['update', where.slug, data.content]); return { slug: where.slug, content: data.content, updatedAt: new Date('2026-11-30T11:00:00.000Z') } },
      create: async ({ data }) => { calls.push(['create', data.slug, data.content]); return { ...data, updatedAt: new Date('2026-11-30T11:00:00.000Z') } },
    },
  }
  const prisma = { $transaction: async (fn) => fn(tx) }
  let code = await readFile(new URL('../src/lib/settingsapi.js', import.meta.url), 'utf8')
  code = code.replace(/^import .*$/gm, '').replace(/export async function /g, 'async function ')
  const deps = { NextResponse, prisma, readCapped, versionStamp, requireAdmin: async () => (admin ? { user: { email: 'a@assuml.test' } } : new Response(null, { status: 403 })) }
  const { saveSettings } = new Function(...Object.keys(deps), `${code}\nreturn { saveSettings }`)(...Object.values(deps))
  return { saveSettings, calls }
}
const jreq = (obj) => ({ body: new Blob([typeof obj === 'string' ? obj : JSON.stringify(obj)]).stream() })
const tiers = [{ name: 'Base', amount: 50 }]

test('senza ruolo admin: 403 e nessuna scrittura', async () => {
  const a = await load({ admin: false })
  assert.equal((await a.saveSettings(jreq({ content: { tiers }, expectedUpdatedAt: '' }), SUPPORT_SLUG, normalizeSupport)).status, 403)
  assert.equal(a.calls.length, 0)
})

test('corpo: tetto, JSON, versione obbligatoria, contenuto validato', async () => {
  const a = await load()
  assert.equal((await a.saveSettings(jreq('x'.repeat(70000)), SUPPORT_SLUG, normalizeSupport)).status, 413)
  assert.equal((await a.saveSettings(jreq('{no'), SUPPORT_SLUG, normalizeSupport)).status, 400)
  assert.equal((await a.saveSettings(jreq({ content: { tiers } }), SUPPORT_SLUG, normalizeSupport)).status, 422)
  assert.equal((await a.saveSettings(jreq({ content: { tiers: [{ name: '', amount: 1 }] }, expectedUpdatedAt: '' }), SUPPORT_SLUG, normalizeSupport)).status, 422)
  assert.equal((await a.saveSettings(jreq({ content: { iban: 'CH00' }, expectedUpdatedAt: '' }), SHOP_SLUG, normalizeShopSettings)).status, 422)
  assert.equal(a.calls.length, 0)
})

test('prima configurazione: crea la riga; poi aggiorna solo con la versione giusta', async () => {
  const a = await load()
  const r = await a.saveSettings(jreq({ content: { tiers, extra: 'via' }, expectedUpdatedAt: '' }), SUPPORT_SLUG, normalizeSupport)
  assert.equal(r.status, 200)
  assert.deepEqual(a.calls[0], ['lock', 'project:sostienici'])
  assert.equal(a.calls[1][0], 'create')
  assert.equal(a.calls[1][2].extra, undefined)
  assert.equal(r.body.updatedAt, '2026-11-30T11:00:00.000Z')
  const b = await load({ row: true })
  assert.equal((await b.saveSettings(jreq({ content: { tiers }, expectedUpdatedAt: '' }), SUPPORT_SLUG, normalizeSupport)).status, 409)
  assert.equal((await b.saveSettings(jreq({ content: { tiers }, expectedUpdatedAt: '2026-01-01T00:00:00.000Z' }), SUPPORT_SLUG, normalizeSupport)).status, 409)
  const ok = await b.saveSettings(jreq({ content: { manual: false }, expectedUpdatedAt: AT.toISOString() }), SHOP_SLUG, normalizeShopSettings)
  assert.equal(ok.status, 200)
  assert.equal(b.calls.at(-1)[0], 'update')
  assert.equal(b.calls.at(-1)[1], 'shop')
})
