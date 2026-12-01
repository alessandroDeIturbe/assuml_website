import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'

const source = readFileSync(new URL('../src/app/appunti/upload/page.jsx', import.meta.url), 'utf8')
const limitDeclaration = source.match(/const MAX_MB\s*=\s*\d+/)?.[0]
const handler = source.match(/  function handleFileSelection\(f\) \{[\s\S]*?\n  \}/)?.[0]
assert.ok(limitDeclaration && handler, 'upload selection handler and limit must exist')

function selectionHarness() {
  const state = { file: null, error: '', title: '', input: { value: '' } }
  const context = {
    setFile: file => { state.file = file },
    setErrorMsg: error => { state.error = error },
    setTitle: title => { state.title = title; context.title = title },
    title: '',
    fileRef: { current: state.input },
    t: (key, vars) => key + " " + (vars?.max ?? ""),
  }
  vm.createContext(context)
  const select = vm.runInContext(`${limitDeclaration}; (${handler})`, context)
  return { state, select }
}

const MiB = 1024 * 1024

test('accepts a file exactly 25 MiB', () => {
  const { state, select } = selectionHarness()
  const file = { name: 'synthetic.pdf', size: 25 * MiB }
  select(file)
  assert.equal(state.file, file)
  assert.equal(state.error, '')
})

test('rejects a file one byte over 25 MiB and clears the prior selection', () => {
  const { state, select } = selectionHarness()
  select({ name: 'previous.pdf', size: MiB })
  state.input.value = 'previous.pdf'
  select({ name: 'oversized.pdf', size: 25 * MiB + 1 })
  assert.equal(state.file, null)
  assert.equal(state.input.value, '')
  assert.match(state.error, /25/)
})
