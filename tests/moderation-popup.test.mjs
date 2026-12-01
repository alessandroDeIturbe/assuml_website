import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

// Estrae una funzione da un componente admin (stesso metodo dei test delle route) e la lega a dipendenze finte
async function extract(file, start, end, name, env) {
  const src = await readFile(new URL(`../src/components/admin/${file}`, import.meta.url), 'utf8')
  const i = src.indexOf(start), j = src.indexOf(end)
  assert.ok(i >= 0 && j > i, `${name} non trovato in ${file}`)
  return new Function(...Object.keys(env), `${src.slice(i, j)}; return ${name}`)(...Object.values(env))
}

const reply = (status, body = {}) => ({ ok: status < 300, status, json: async () => body })

function notesEnv(status, body) {
  const calls = { sent: null, removed: [], dropped: [], selected: [] }
  const env = {
    fetch: async (url, init) => { calls.sent = { url, body: JSON.parse(init.body) }; return reply(status, body) },
    notify: () => {}, router: { refresh: () => {} },
    removeNote: id => calls.removed.push(id), dropPreview: id => calls.dropped.push(id), setSelectedId: id => calls.selected.push(id),
  }
  return { env, calls }
}
const loadModerate = env => extract('NotesQueue.jsx', '  async function moderate(', '  function nextAfter(', 'moderate', env)

test('moderate: approvazione con l\'ETag ricevuto e senza motivo', async () => {
  const { env, calls } = notesEnv(200)
  await (await loadModerate(env))('n1', 'approve', '', '"e1"')
  assert.equal(calls.sent.url, '/api/admin/notes/n1/moderate')
  assert.deepEqual(calls.sent.body, { action: 'approve', expectedEtag: '"e1"' })
  assert.deepEqual(calls.removed, ['n1'])
})

test('moderate: il rifiuto invia il motivo', async () => {
  const { env, calls } = notesEnv(200)
  await (await loadModerate(env))('n1', 'reject', 'Duplicato', undefined)
  assert.equal(calls.sent.body.action, 'reject')
  assert.equal(calls.sent.body.reason, 'Duplicato')
})

test('moderate: 409 "Nota già moderata" toglie la riga', async () => {
  const { env, calls } = notesEnv(409, { error: 'Nota già moderata' })
  await (await loadModerate(env))('n1', 'approve', '', '"e1"')
  assert.deepEqual(calls.removed, ['n1'])
})

test('moderate: altri 409 non tolgono la riga e forzano una nuova anteprima', async () => {
  const { env, calls } = notesEnv(409, { error: 'Il file è cambiato dopo la visione: rivedilo' })
  await (await loadModerate(env))('n1', 'approve', '', '"e1"')
  assert.deepEqual(calls.removed, [])
  assert.deepEqual(calls.dropped, ['n1'])
  assert.deepEqual(calls.selected, ['n1'])
})

test('approve: l\'ETag è quello visionato al clic, anche se l\'anteprima cambia durante l\'attesa', async () => {
  let run = null, args = null
  const preview = { status: 'ok', etag: '"e1"' }
  const approve = await extract('NotesQueue.jsx', '  function approve() {', '  function reject(e) {', 'approve', {
    selected: { id: 'n1' }, pending: {}, preview, DELAY_S: 6, notify: () => {}, nextAfter: () => null, setSelectedId: () => {}, undo: () => {}, detailRef: { current: null },
    schedule: (id, label, fn) => { run = fn }, moderate: (...a) => { args = a },
  })
  approve()
  preview.etag = '"e2"'
  run()
  assert.deepEqual(args, ['n1', 'approve', '', '"e1"'])
})

test('approve: senza anteprima caricata non programma nulla', async () => {
  let scheduled = false
  const approve = await extract('NotesQueue.jsx', '  function approve() {', '  function reject(e) {', 'approve', {
    selected: { id: 'n1' }, pending: {}, preview: { status: 'loading' }, DELAY_S: 6, notify: () => {}, nextAfter: () => null, setSelectedId: () => {}, undo: () => {}, detailRef: { current: null },
    schedule: () => { scheduled = true }, moderate: () => {},
  })
  approve()
  assert.equal(scheduled, false)
})

test('unlock: invia la chiave della ricevuta visionata', async () => {
  let sent = null
  const unlock = await extract('ReceiptsQueue.jsx', '  async function unlock(', '  function nextAfter(', 'unlock', {
    fetch: async (url, init) => { sent = { url, body: JSON.parse(init.body) }; return reply(200, {}) },
    notify: () => {}, router: { refresh: () => {} }, dropPreview: () => {}, removePurchase: () => {}, window: { location: { reload: () => {} } },
  })
  await unlock('p1', 'payment-receipts/u/p1.png')
  assert.equal(sent.url, '/api/admin/purchases/p1')
  assert.deepEqual(sent.body, { expectedReceiptKey: 'payment-receipts/u/p1.png' })
})
