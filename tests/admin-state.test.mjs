import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

// Ogni setter setX(...) usato in un componente admin deve essere dichiarato con useState: un setter mancante rompe la pagina a runtime e la build non lo vede
const dir = new URL('../src/components/admin/', import.meta.url)
test('componenti admin: nessun setter useState non dichiarato', () => {
  for (const f of fs.readdirSync(dir).filter(n => n.endsWith('.jsx') && !n.includes('pre-modification'))) {
    const s = fs.readFileSync(new URL(f, dir), 'utf8')
    const declared = new Set([...s.matchAll(/const \[\w+, (set\w+)\] = useState/g)].map(m => m[1]))
    const defined = new Set([...s.matchAll(/(?:function|const|let)\s+(set\w+)/g)].map(m => m[1]))
    for (const [, name] of s.matchAll(/\b(set[A-Z]\w*)\(/g)) assert.ok(declared.has(name) || defined.has(name) || /^set(Timeout|Interval)$/.test(name), `${f}: ${name} non dichiarato`)
  }
})
