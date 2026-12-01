// Offline: conversione dei due progetti storici nella forma comune (deploy/projects-v4.mjs)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fromCisiamo, fromRamificazioni, needsMigration } from '../deploy/projects-v4.mjs'
import { normalizeProject } from '../src/lib/projects.mjs'

const loc = (l) => JSON.parse(readFileSync(new URL(`../src/locales/${l}.json`, import.meta.url), 'utf8'))
const it = loc('it'), en = loc('en')
const key = `img/${'b'.repeat(64)}.png`

test('needsMigration: solo righe senza titolo', () => {
  assert.equal(needsMigration(undefined), true)
  assert.equal(needsMigration({ subtitle: 'x' }), true)
  assert.equal(needsMigration({ name: 'CiSIamo Podcast' }), false)
})

test('cisiamo senza DB: tutti i testi visibili oggi, in italiano e in inglese', () => {
  const { content, skipped } = fromCisiamo(undefined, it.podcast, en.podcast, key)
  const n = normalizeProject(content)
  assert.equal(n.ok, true, n.error)
  const v = n.value
  assert.equal(v.name, 'CiSIamo Podcast')
  assert.equal(v.subtitle, it.podcast.subtitle)
  assert.equal(v.subtitle_en, en.podcast.subtitle)
  assert.equal(v.kicker, it.podcast.hubLabel)
  assert.equal(v.cover, key)
  assert.ok(v.feed.endsWith('user=CiSIamoPodcast'))
  assert.deepEqual(v.links.map(l => [l.hero, new URL(l.url).hostname]), [[true, 'open.spotify.com'], [true, 'www.youtube.com']])
  assert.equal(v.links[0].label_en, en.podcast.spotifyBtn)
  assert.ok(v.sections[0].text.includes(it.podcast.whoPara1) && v.sections[0].text.includes(it.podcast.whoPara2))
  assert.ok(v.sections[0].text_en.includes(en.podcast.whoPara2))
  assert.equal(v.sections[0].kicker, it.podcast.projectLabel)
  assert.equal(v.partners.length, it.podcast.partners.length)
  assert.equal(v.partners[0].url, '/ramificazioni')
  assert.equal(v.partners[1].url, '')
  assert.equal(v.partners[0].role_en, en.podcast.partners[0].role)
  assert.equal(v.partnersTitle_en, en.podcast.partnersLabel)
  assert.equal(v.published, true)
  assert.equal(v.tone, 2)
  assert.deepEqual(skipped, [])
})

test('cisiamo con DB storico: il DB vince e vale in entrambe le lingue', () => {
  const db = { subtitle: 'Nuovo sottotitolo', partners: [{ name: 'X', role: 'Y', href: 'https://x.org' }], extra: 1 }
  const { content, skipped } = fromCisiamo(db, it.podcast, en.podcast)
  const v = normalizeProject(content).value
  assert.equal(v.subtitle, 'Nuovo sottotitolo')
  assert.equal(v.subtitle_en, '')
  assert.deepEqual(v.partners, [{ name: 'X', role: 'Y', role_en: '', url: 'https://x.org', logo: null }])
  assert.equal(v.cover, null)
  assert.deepEqual(skipped, ['extra'])
})

test('ramificazioni: manifesto, programma senza date, partner, bottone mailto', () => {
  const { content } = fromRamificazioni({}, it.ramificazioni, en.ramificazioni, key)
  const n = normalizeProject(content)
  assert.equal(n.ok, true, n.error)
  const v = n.value
  assert.equal(v.name, 'Festival Ramificazioni')
  assert.equal(v.subtitle, it.ramificazioni.heroPara1)
  assert.equal(v.sections[0].title, it.ramificazioni.manifestoTitle)
  assert.equal(v.sections[0].title_en, en.ramificazioni.manifestoTitle)
  assert.equal(v.eventsTitle, it.ramificazioni.programLabel)
  assert.equal(v.events.length, it.ramificazioni.events.length)
  assert.deepEqual(v.events[0], { title: it.ramificazioni.events[0].titolo, title_en: en.ramificazioni.events[0].titolo, date: '', place: it.ramificazioni.events[0].luogo, place_en: en.ramificazioni.events[0].luogo, text: it.ramificazioni.events[0].desc, text_en: en.ramificazioni.events[0].desc })
  assert.deepEqual(v.partners.map(p => p.name), it.ramificazioni.festivalPartners)
  assert.deepEqual(v.links.map(l => [l.url, l.hero]), [['mailto:studenti@conservatorio.ch', true]])
  assert.equal(v.tone, 3)
})

test('ramificazioni con DB storico: eventi e partner dal DB, campi non mostrati segnalati', () => {
  const db = { edition: 'II', heroPara2: 'x', manifesto1: 'M1', events: [{ titolo: 'T', desc: 'D', luogo: 'L' }], festivalPartners: ['A'] }
  const { content, skipped } = fromRamificazioni(db, it.ramificazioni, en.ramificazioni)
  const v = normalizeProject(content).value
  assert.deepEqual(v.events, [{ title: 'T', title_en: '', date: '', place: 'L', place_en: '', text: 'D', text_en: '' }])
  assert.deepEqual(v.partners.map(p => p.name), ['A'])
  assert.ok(v.sections[0].text.startsWith('M1'))
  assert.equal(v.sections[0].text_en, '')
  assert.deepEqual(skipped.sort(), ['edition', 'heroPara2'])
})
