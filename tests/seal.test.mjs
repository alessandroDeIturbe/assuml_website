import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import crypto from 'node:crypto'
import { spawnSync } from 'node:child_process'

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sealtest-'))   // lasciata in os.tmpdir (nessuna cancellazione)
const seal = new URL('../deploy/seal.mjs', import.meta.url).pathname
const keyf = `${dir}/k`; fs.writeFileSync(keyf, crypto.randomBytes(32).toString('base64'))
const run = (...a) => spawnSync('node', [seal, ...a], { encoding: 'utf8' })
const plain = crypto.randomBytes(200_000); fs.writeFileSync(`${dir}/p`, plain)
run('enc', `${dir}/p`, `${dir}/e`, keyf)

test('roundtrip', () => { assert.equal(run('dec', `${dir}/e`, `${dir}/o1`, keyf).status, 0); assert.ok(fs.readFileSync(`${dir}/o1`).equals(plain)) })
for (const [name, at] of [['tag', -1], ['centro', 100_000], ['iv', 7]]) test(`N5: ${name} alterato -> rifiutato e NESSUN testo in chiaro su disco`, () => {
  const b = Buffer.from(fs.readFileSync(`${dir}/e`)); b[at < 0 ? b.length + at : at] ^= 1; fs.writeFileSync(`${dir}/t_${name}`, b)
  const r = run('dec', `${dir}/t_${name}`, `${dir}/o_${name}`, keyf)
  assert.equal(r.status, 1); assert.match(r.stderr, /non autentico/)
  assert.ok(!fs.existsSync(`${dir}/o_${name}`) && !fs.existsSync(`${dir}/o_${name}.rejected`))
})
test('troncato e chiave sbagliata rifiutati', () => {
  fs.writeFileSync(`${dir}/tr`, fs.readFileSync(`${dir}/e`).subarray(0, -5)); assert.equal(run('dec', `${dir}/tr`, `${dir}/otr`, keyf).status, 1)
  fs.writeFileSync(`${dir}/k2`, crypto.randomBytes(32).toString('base64')); assert.equal(run('dec', `${dir}/e`, `${dir}/ok2`, `${dir}/k2`).status, 1)
  assert.ok(!fs.existsSync(`${dir}/otr`) && !fs.existsSync(`${dir}/ok2`))
})
test('chk: verifica l\'autenticità SENZA scrivere nulla (nessun file di output, nemmeno se l\'argomento out è un percorso esistente)', () => {
  const before = fs.readdirSync(dir).length
  const ok = run('chk', `${dir}/e`, '-', keyf); assert.equal(ok.status, 0, ok.stderr)
  const b = Buffer.from(fs.readFileSync(`${dir}/e`)); b[100_000] ^= 1; fs.writeFileSync(`${dir}/t_chk`, b)
  const bad = run('chk', `${dir}/t_chk`, '/dev/null', keyf); assert.equal(bad.status, 1); assert.match(bad.stderr, /non autentico/)
  assert.equal(run('chk', `${dir}/e`, '-', `${dir}/k2`).status, 1, 'chiave sbagliata')
  assert.equal(fs.readdirSync(dir).length, before + 1, 'solo il file alterato creato dal test: nessun output né .rejected')
  assert.ok(fs.existsSync('/dev/null'), '/dev/null intatto')
  assert.ok(!fs.existsSync('-') && !fs.existsSync('/dev/null.rejected'), 'nessun file "-" nella cartella corrente (l\'argomento out è ignorato)')
})
