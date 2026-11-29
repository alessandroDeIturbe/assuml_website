import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { consoleLink } from '../src/lib/consolelink.js'

test('consoleLink: senza configurazione esplicita o con URL locali/non raggiungibili da remoto = nessun link (null)', () => {
  for (const v of [undefined, null, '', '   ', 'http://localhost:9001', 'http://LOCALHOST:9001/', 'http://127.0.0.1:9001', 'http://127.1.2.3', 'http://0.0.0.0:9001',
    'http://[::1]:9001', 'http://foo.localhost:9001', 'http://nas.local:9001', 'http://169.254.1.1'])
    assert.equal(consoleLink(v), null, String(v))
})
test('consoleLink: schemi non http(s), URL non validi e credenziali nell\'URL = null', () => {
  for (const v of ['ftp://console.example.org', 'javascript:alert(1)', 'data:text/html,x', 'file:///etc/passwd', 'not a url', '//console.example.org',
    'https://user:pw@console.example.org', 'https://user@console.example.org'])
    assert.equal(consoleLink(v), null, String(v))
})
test('consoleLink: URL pubblico esplicito accettato (normalizzato, senza spazi); rete privata solo se configurata di proposito', () => {
  assert.equal(consoleLink('https://console.example.org:9001/ui?x=1'), 'https://console.example.org:9001/ui?x=1')
  assert.equal(consoleLink('  https://console.example.org  '), 'https://console.example.org/')
  assert.equal(consoleLink('http://192.168.1.10:9001'), 'http://192.168.1.10:9001/')
})
test('StoragePanel: nessun default localhost per la console e uso di consoleLink (regressione: link irraggiungibile da remoto)', () => {
  const src = fs.readFileSync(new URL('../src/components/admin/StoragePanel.jsx', import.meta.url), 'utf8')
  assert.ok(!/localhost:9001/.test(src), 'nessun default http://localhost:9001')
  assert.ok(/consoleLink\(process\.env\.NEXT_PUBLIC_MINIO_CONSOLE\)/.test(src), 'usa consoleLink(NEXT_PUBLIC_MINIO_CONSOLE)')
  assert.ok(/MINIO_CONSOLE\s*\?/.test(src) || /MINIO_CONSOLE\s*&&/.test(src), 'il link è condizionato')
})
