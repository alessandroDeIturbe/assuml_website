import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

async function loadView(env) {
  const source = await readFile(new URL('../src/app/admin/AdminClient.jsx', import.meta.url), 'utf8')
  const fn = source.slice(source.indexOf('  async function viewNote('), source.indexOf('  async function moderate('))
  return new Function(...Object.keys(env), `${fn}; return viewNote`)(...Object.values(env))
}

test('popup bloccato non abilita approvazione', async () => {
  let seen = {}, fetched = false
  const view = await loadView({ window: { open: () => null }, alert: () => {}, fetch: async () => { fetched = true; return { ok: true, headers: { get: () => 'etag' }, blob: async () => new Blob(['test']) } }, URL, setSeenEtag: f => { seen = f(seen) } })
  await view('note')
  assert.ok(!seen.note)
  assert.equal(fetched, false)
})
