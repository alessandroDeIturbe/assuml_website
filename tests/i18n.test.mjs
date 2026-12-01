// Offline: funzioni della lingua, parità delle chiavi it/en, chiavi usate nel codice presenti nei dizionari
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile, readdir } from 'node:fs/promises'
import { normLang, dateLocale, makeT, pickLang, mergePages } from '../src/lib/i18n.mjs'

const root = new URL('../', import.meta.url)
const json = async (p) => JSON.parse(await readFile(new URL(p, root), 'utf8'))
const keys = (o, pre = '') => Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' && !Array.isArray(v) ? keys(v, `${pre}${k}.`) : [`${pre}${k}`])).sort()

async function dicts() {
  const files = (await readdir(new URL('src/locales/pages/', root))).filter(f => f.endsWith('.json'))
  const pages = {}
  for (const f of files) pages[f.slice(0, -5)] = await json(`src/locales/pages/${f}`)
  return { base: { it: await json('src/locales/it.json'), en: await json('src/locales/en.json') }, pages }
}

test('makeT: ripiego italiano, chiave nuda solo se manca ovunque, variabili', () => {
  const t = makeT({ a: { b: 'Hi {name}' } }, { a: { b: 'Ciao {name}', c: 'Solo IT' } })
  assert.equal(t('a.b', { name: 'Ada' }), 'Hi Ada')
  assert.equal(t('a.c'), 'Solo IT')
  assert.equal(t('a.z'), 'a.z')
  assert.equal(t('a.b', { altro: 1 }), 'Hi {name}')
  assert.equal(normLang('en'), 'en')
  assert.equal(normLang('fr'), 'it')
  assert.equal(normLang(undefined), 'it')
  assert.equal(dateLocale('en'), 'en-GB')
})

test('pickLang: campo inglese solo se compilato', () => {
  const row = { title: 'Concerto', title_en: 'Concert', body: 'Testo', body_en: '   ' }
  assert.equal(pickLang(row, 'title', 'en'), 'Concert')
  assert.equal(pickLang(row, 'title', 'it'), 'Concerto')
  assert.equal(pickLang(row, 'body', 'en'), 'Testo')
  assert.equal(pickLang(null, 'title', 'en'), undefined)
})

test('dizionari: stesse chiavi in italiano e in inglese, nessun namespace in conflitto', async () => {
  const { base, pages } = await dicts()
  assert.deepEqual(keys(base.en), keys(base.it), 'it.json / en.json')
  for (const [ns, d] of Object.entries(pages)) {
    assert.deepEqual(Object.keys(d).sort(), ['en', 'it'], ns)
    assert.deepEqual(keys(d.en), keys(d.it), `pages/${ns}.json`)
    assert.equal(Object.hasOwn(base.it, ns), false, `namespace ${ns} già in it.json`)
  }
  const m = mergePages(base.it, pages, 'it')
  assert.equal(typeof m.nav, 'object')
})

test('ogni chiave t(\'ns.chiave\') usata nel codice esiste in italiano', async () => {
  const { base, pages } = await dicts()
  const t = makeT(mergePages(base.it, pages, 'it'))
  const missing = []
  async function walk(dir) {
    for (const e of await readdir(dir, { withFileTypes: true })) {
      const p = new URL(e.name + (e.isDirectory() ? '/' : ''), dir)
      if (e.isDirectory()) { if (e.name !== 'admin' && e.name !== 'api') await walk(p); continue }
      if (!/\.(jsx|js)$/.test(e.name) || e.name.includes('pre-modification')) continue
      const src = await readFile(p, 'utf8')
      for (const [, k] of src.matchAll(/(?<![\w.])t\('([a-zA-Z0-9_]+\.[a-zA-Z0-9_.]+)'/g)) if (t(k) === k) missing.push(`${e.name}: ${k}`)
    }
  }
  await walk(new URL('src/', root))
  assert.deepEqual(missing, [])
})
