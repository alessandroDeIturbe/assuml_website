import { test } from 'node:test'
import assert from 'node:assert/strict'
import { slugify, slugError, isHttpUrl, isLinkUrl, normalizeProject, listProjects, hrefFor, parseYoutubeFeed, TONES } from '../src/lib/projects.mjs'

test('slugify e slugError', () => {
  assert.equal(slugify('Festival d’Autunno 2027!'), 'festival-d-autunno-2027')
  assert.equal(slugify('  Àrte & Città  '), 'arte-citta')
  assert.equal(slugError('ok-slug'), null)
  for (const bad of ['a', 'A-b', 'con spazio', 'x'.repeat(41), '-inizio', 'fine-', 'ù']) assert.ok(slugError(bad), bad)
  for (const r of ['statuto', 'nuovo', 'progetti']) assert.match(slugError(r), /riservato/)
  // cisiamo e ramificazioni sono progetti normali: se la riga manca si ricreano da "Nuovo progetto"
  assert.equal(slugError('cisiamo'), null)
  assert.equal(slugError('ramificazioni'), null)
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

test('listProjects: solo righe Project, statuto escluso, indirizzi storici per cisiamo e ramificazioni', () => {
  const rows = [
    { slug: 'statuto', content: {}, updatedAt: new Date() },
    { slug: 'coro', content: { name: 'Coro', published: true, order: 1 }, updatedAt: new Date('2026-11-29T10:00:00Z') },
    { slug: 'cisiamo', content: { name: 'CiSIamo Podcast', published: true, order: -20 }, updatedAt: new Date('2026-11-28T10:00:00Z') },
  ]
  const l = listProjects(rows)
  assert.deepEqual(l.map(p => p.slug), ['cisiamo', 'coro'])
  assert.equal(l[0].href, '/cisiamo')
  assert.equal(l[0].editHref, '/admin/progetti/cisiamo')
  assert.equal(l[0].legacy, undefined)
  assert.equal(l[1].href, '/progetti/coro')
  assert.equal(l[1].editHref, '/admin/progetti/coro')
  // una riga ancora nella forma storica (migrazione non eseguita) compare come bozza col suo slug, non rompe l'elenco
  assert.deepEqual(listProjects([{ slug: 'ramificazioni', content: { heroPara1: 'x' }, updatedAt: null }]).map(p => [p.name, p.published]), [['ramificazioni', false]])
  assert.equal(hrefFor('ramificazioni'), '/ramificazioni')
  assert.equal(hrefFor('coro'), '/progetti/coro')
})

test("V5: slug riservati per le impostazioni (sostienici, shop) e tono nell'elenco", () => {
  assert.match(slugError('sostienici'), /riservato/)
  assert.match(slugError('shop'), /riservato/)
  const l = listProjects([
    { slug: 'shop', content: { iban: 'x' }, updatedAt: null },
    { slug: 'sostienici', content: { tiers: [] }, updatedAt: null },
    { slug: 'coro', content: { name: 'Coro', published: true, tone: 2 }, updatedAt: null },
  ])
  assert.deepEqual(l.map(p => [p.slug, p.tone]), [['coro', 2]])
})

test('normalizeProject: un URL non valido non resta nel valore', () => {
  const v = normalizeProject({ name: 'x', links: [{ label: 'X', url: 'javascript:alert(1)' }], partners: [{ name: 'P', url: 'javascript:alert(2)' }] }).value
  assert.deepEqual(v.links, [])
  assert.deepEqual(v.partners, [{ name: 'P', role: '', role_en: '', url: '', logo: null }])
})

test('normalizeProject: campi inglesi facoltativi con gli stessi limiti', () => {
  const v = normalizeProject({ name: 'Coro', name_en: ' Choir ', description_en: 'Hello' }).value
  assert.equal(v.name_en, 'Choir')
  assert.equal(v.subtitle_en, '')
  assert.equal(v.description_en, 'Hello')
  assert.equal(normalizeProject({ name: 'x', name_en: 'y'.repeat(121) }).ok, false)
})

test('isLinkUrl: http(s), mailto e pagine del sito; niente schemi pericolosi', () => {
  for (const u of ['https://x.org', '/ramificazioni', '/', 'mailto:studenti@conservatorio.ch']) assert.ok(isLinkUrl(u), u)
  for (const u of ['javascript:alert(1)', '//evil.org', '/\\evil.org', 'mailto:', 'mailto:a@b', 'data:text/html,x', '#', 'ftp://x.org', 'https://u:p@x.org']) assert.equal(isLinkUrl(u), false, u)
})

test('normalizeProject: campi V4 (etichetta, logo, feed, traduzioni, bottoni in testata)', () => {
  const key = `img/${'a'.repeat(64)}.png`
  const r = normalizeProject({
    name: 'P', kicker: ' Hub ', cover: key, feed: 'https://www.youtube.com/feeds/videos.xml?user=CiSIamoPodcast',
    sections: [{ kicker: 'K', title: 'Suono\ncome', title_en: 'Sound', text: 'T', image: key, alt: 'Foto' }, { image: key }],
    events: [{ title: 'E', title_en: 'E en', place: 'L', place_en: 'L en' }],
    partners: [{ name: 'Festival', role: 'Partner principale', role_en: 'Main partner', url: '/ramificazioni', logo: key }],
    links: [{ label: 'Scrivici', label_en: 'Write', url: 'mailto:a@b.ch', hero: true }, { label: 'Sito', url: 'https://x.org', hero: 'sì' }],
  })
  assert.equal(r.ok, true, r.error)
  assert.equal(r.value.kicker, 'Hub')
  assert.equal(r.value.cover, key)
  assert.equal(r.value.sections.length, 2)
  assert.equal(r.value.sections[0].title, 'Suono\ncome')
  assert.equal(r.value.partners[0].url, '/ramificazioni')
  assert.equal(r.value.links[0].hero, true)
  assert.equal(r.value.links[1].hero, false)
  assert.equal(r.value.events[0].place_en, 'L en')
  // default per i progetti già esistenti
  const d = normalizeProject({ name: 'Vecchio' }).value
  assert.equal(d.cover, null)
  assert.equal(d.feed, '')
  assert.equal(d.kicker, '')
  // valori non ammessi: errore e fuori dal valore
  for (const bad of [{ cover: 'https://x.org/a.png' }, { feed: 'https://evil.org/feed' }, { sections: [{ title: 'x', image: 'ricevute/x.pdf' }] }, { partners: [{ name: 'P', logo: '../x' }] }]) {
    const b = normalizeProject({ name: 'x', ...bad })
    assert.equal(b.ok, false, JSON.stringify(bad))
  }
  assert.equal(normalizeProject({ name: 'x', cover: 'https://x.org/a.png' }).value.cover, null)
  assert.equal(normalizeProject({ name: 'x', feed: 'https://evil.org/feed' }).value.feed, '')
})

test('parseYoutubeFeed: id, titolo con entità, data; massimo 8; testo non valido = []', () => {
  const entry = (i) => `<entry><id>yt:video:abcdefghij${i}</id><yt:videoId>abcdefghij${i}</yt:videoId><title>Puntata ${i} &amp; ospiti</title><published>2026-11-0${i}T10:00:00+00:00</published></entry>`
  const xml = `<feed><title>Canale</title>${Array.from({ length: 9 }, (_, i) => entry(i + 1)).join('')}</feed>`
  const eps = parseYoutubeFeed(xml)
  assert.equal(eps.length, 8)
  assert.deepEqual(eps[0], { id: 'abcdefghij1', title: 'Puntata 1 & ospiti', date: '2026-11-01', url: 'https://www.youtube.com/watch?v=abcdefghij1', thumb: 'https://i.ytimg.com/vi/abcdefghij1/mqdefault.jpg' })
  assert.deepEqual(parseYoutubeFeed('<html>errore</html>'), [])
  assert.deepEqual(parseYoutubeFeed(undefined), [])
  assert.deepEqual(parseYoutubeFeed('<entry><yt:videoId>"><script></yt:videoId></entry>'), [])
})
