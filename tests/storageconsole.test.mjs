import { test } from 'node:test'
import assert from 'node:assert/strict'
import { storageConsoleTarget } from '../src/lib/consolelink.js'

const OK = 'http://127.0.0.1:65502/buckets/'

test('dal Mac: reindirizza alla console su loopback', () => {
  assert.deepEqual(storageConsoleTarget(OK, '127.0.0.1:3431', null), { url: OK })
  assert.deepEqual(storageConsoleTarget('http://localhost:65502', 'localhost:3430', ''), { url: 'http://localhost:65502/' })
  assert.deepEqual(storageConsoleTarget(OK, '[::1]:3430', null), { url: OK })
})

test('da remoto (Cloudflare o Host non di loopback): nessun redirect', () => {
  assert.deepEqual(storageConsoleTarget(OK, '127.0.0.1:3400', '203.0.113.9'), { reason: 'remoto' })
  assert.deepEqual(storageConsoleTarget(OK, 'assuml-web.assuml.workers.dev', null), { reason: 'remoto' })
  assert.deepEqual(storageConsoleTarget(OK, '', null), { reason: 'remoto' })
})

test('URL assente o non di loopback: non configurata', () => {
  for (const v of [undefined, '', 'non un url', 'https://127.0.0.1:65502', 'http://192.168.1.5:8888', 'http://console.example.org:8888', 'http://u:p@127.0.0.1:65502', 'http://127.0.0.1/', 'javascript:alert(1)'])
    assert.deepEqual(storageConsoleTarget(v, '127.0.0.1:3431', null), { reason: 'non-configurata' }, String(v))
})
