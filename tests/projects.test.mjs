import { test } from 'node:test'
import assert from 'node:assert/strict'
import { slugify, slugError, isHttpUrl, normalizeProject, listProjects, TONES } from '../src/lib/projects.mjs'

test('slugify e slugError', () => {
  assert.equal(slugify('Festival d’Autunno 2027!'), 'festival-d-autunno-2027')
  assert.equal(slugify('  Àrte & Città  '), 'arte-citta')
  assert.equal(slugError('ok-slug'), null)
  for (const bad of ['a', 'A-b', 'con spazio', 'x'.repeat(41), '-inizio', 'fine-', 'ù']) assert.ok(slugError(bad), bad)
  for (const r of ['statuto', 'cisiamo', 'ramificazioni', 'nuovo']) assert.match(slugError(r), /riservato/)
  assert.equal(TONES.length, 9)
})

test('isHttpUrl: solo http/https senza credenziali', () => {
  assert.ok(isHttpUrl('https://assuml.ch/x'))
  assert.ok(isHttpUrl('http://example.org'))
  for (const u of ['javascript:alert(1)', 'data:text/html,x', 'ftp://x.org', '//x.org', 'https://u:p@x.org', 'non un url']) assert.equal(isHttpUrl(u), false, u)
})

test('normalizeProject: valori ripuliti e limiti', () => {
  const r = normalizeProject({ name: '  Coro  ', tone: 2, order: 3, published: true, sections: [{ title: 'A', text: 'B' }, { title: '', text: '' }], links: [{ label: 'Sito', url: 'https://coro.ch' }], partners: [{ name: 'OSI', url: '' }], events: [{ title: 'Prova', date: '2027-01-10', place: 'Lugano', text: '' }], extra: 'ignorato' })
  assert.equal(r.ok, true)
  assert.equal(r.value.name, 'Coro')
  assert.equal(r.value.sections.length, 1)
  assert.equal(r.value.extra, undefined)
  assert.equal(r.value.tone, 2)
  assert.equal(normalizeProject({ name: '' }).ok, false)
  assert.match(normalizeProject({ name: 'x', links: [{ label: 'X', url: 'javascript:alert(1)' }] }).error, /http/)
  assert.match(normalizeProject({ name: 'x', events: [{ title: 'E', date: '10/01/2027' }] }).error, /data/)
  assert.equal(normalizeProject({ name: 'x', tone: 12 }).value.tone, 4)
  assert.equal(normalizeProject({ name: 'x', published: true, archived: true }).value.published, false)
  assert.equal(normalizeProject({ name: 'x', sections: Array.from({ length: 21 }, () => ({ title: 't' })) }).ok, false)
  assert.equal(normalizeProject({ name: 'x', description: 'y'.repeat(5001) }).ok, false)
})

test('listProjects: i due storici sempre presenti, statuto escluso', () => {
  const rows = [
    { slug: 'statuto', content: {}, updatedAt: new Date() },
    { slug: 'coro', content: { name: 'Coro', published: true, order: 1 }, updatedAt: new Date('2026-11-29T10:00:00Z') },
    { slug: 'cisiamo', content: { qualsiasi: 1 }, updatedAt: new Date('2026-11-28T10:00:00Z') },
  ]
  const l = listProjects(rows)
  assert.deepEqual(l.map(p => p.slug), ['cisiamo', 'ramificazioni', 'coro'])
  assert.equal(l[0].legacy, true)
  assert.equal(l[1].updatedAt, null)
  assert.equal(l[2].href, '/progetti/coro')
  assert.equal(l[2].editHref, '/admin/progetti/coro')
})

test('normalizeProject: un URL non valido non resta nel valore', () => {
  const v = normalizeProject({ name: 'x', links: [{ label: 'X', url: 'javascript:alert(1)' }], partners: [{ name: 'P', url: 'javascript:alert(2)' }] }).value
  assert.deepEqual(v.links, [])
  assert.deepEqual(v.partners, [{ name: 'P', url: '' }])
})

test('normalizeProject: campi inglesi facoltativi con gli stessi limiti', () => {
  const v = normalizeProject({ name: 'Coro', name_en: ' Choir ', description_en: 'Hello' }).value
  assert.equal(v.name_en, 'Choir')
  assert.equal(v.subtitle_en, '')
  assert.equal(v.description_en, 'Hello')
  assert.equal(normalizeProject({ name: 'x', name_en: 'y'.repeat(121) }).ok, false)
})
