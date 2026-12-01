// V4: porta cisiamo e ramificazioni dalla forma storica alla forma comune dei progetti. Idempotente, nessuna cancellazione.
// Uso: sh deploy/projects-v4.sh <env> [--apply]   (senza --apply è una prova a vuoto: non scrive niente)
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { tmpdir, homedir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { normalizeProject } from '../src/lib/projects.mjs'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const SLUGS = ['cisiamo', 'ramificazioni']
const LOGOS = { cisiamo: 'public/imgs/logos/logo_cisiamo.png', ramificazioni: 'public/imgs/logos/ramificazioni logo PNG.PNG' }
const s = (v) => (typeof v === 'string' ? v.trim() : '')
const obj = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {})
const join2 = (a, b) => [a, b].filter(Boolean).join('\n\n')

// Come le pagine storiche: il valore del DB vince sul dizionario e allora vale in entrambe le lingue (_en vuoto = testo italiano)
const pick = (db, it, en, k) => (s(db[k]) ? [s(db[k]), ''] : [s(it[k]), s(en[k])])
const unused = (db, used) => Object.keys(db).filter(k => !used.includes(k))

// Una riga già migrata ha il titolo; quelle storiche non l'hanno mai avuto
export const needsMigration = (content) => !s(obj(content).name)

export function fromCisiamo(dbIn, it, en, cover = null) {
  const db = obj(dbIn)
  const [subtitle, subtitle_en] = pick(db, it, en, 'subtitle')
  const [w1, w1e] = pick(db, it, en, 'whoPara1')
  const [w2, w2e] = pick(db, it, en, 'whoPara2')
  const dbP = Array.isArray(db.partners) ? db.partners : null
  const partners = (dbP ?? it.partners ?? []).map((p, i) => ({
    name: s(p?.name), role: s(p?.role), role_en: dbP ? '' : s(en.partners?.[i]?.role),
    url: s(p?.href) === '#' ? '' : s(p?.href), logo: null,
  }))
  return {
    content: {
      name: `${s(it.title1)} ${s(it.title2)}`.trim(), name_en: '', subtitle, subtitle_en, description: '', description_en: '',
      kicker: s(it.hubLabel), kicker_en: s(en.hubLabel), cover,
      feed: 'https://www.youtube.com/feeds/videos.xml?user=CiSIamoPodcast',
      links: [
        { label: s(it.spotifyBtn), label_en: s(en.spotifyBtn), url: 'https://open.spotify.com/show/67aZjwavqo0YFM4he8NE4i', hero: true },
        { label: s(it.youtubeBtn), label_en: s(en.youtubeBtn), url: 'https://www.youtube.com/@CiSIamoPodcast', hero: true },
      ],
      sections: [{
        kicker: s(it.projectLabel), kicker_en: s(en.projectLabel), title: s(it.whoTitle), title_en: s(en.whoTitle),
        text: join2(w1, w2), text_en: w1e && w2e ? join2(w1e, w2e) : '', image: null, alt: '', alt_en: '',
      }],
      eventsTitle: '', eventsTitle_en: '', events: [],
      partnersTitle: s(it.partnersLabel), partnersTitle_en: s(en.partnersLabel), partners,
      tone: 2, order: -20, published: true, archived: false,
    },
    skipped: unused(db, ['subtitle', 'whoPara1', 'whoPara2', 'partners']),
  }
}

export function fromRamificazioni(dbIn, it, en, cover = null) {
  const db = obj(dbIn)
  const [subtitle, subtitle_en] = pick(db, it, en, 'heroPara1')
  const [mt, mte] = pick(db, it, en, 'manifestoTitle')
  const [m1, m1e] = pick(db, it, en, 'manifesto1')
  const [m2, m2e] = pick(db, it, en, 'manifesto2')
  const dbE = Array.isArray(db.events) ? db.events : null
  const dbF = Array.isArray(db.festivalPartners) ? db.festivalPartners : null
  const events = (dbE ?? it.events ?? []).map((e, i) => {
    const t = dbE ? {} : obj(en.events?.[i])
    return { title: s(e?.titolo), title_en: s(t.titolo), date: '', place: s(e?.luogo), place_en: s(t.luogo), text: s(e?.desc), text_en: s(t.desc) }
  })
  return {
    content: {
      name: `${s(it.title1)} ${s(it.title2)}`.trim(), name_en: '', subtitle, subtitle_en, description: '', description_en: '',
      kicker: '', kicker_en: '', cover, feed: '',
      links: [{ label: s(it.contactBtn), label_en: s(en.contactBtn), url: 'mailto:studenti@conservatorio.ch', hero: true }],
      sections: [{
        kicker: s(it.manifestoLabel), kicker_en: s(en.manifestoLabel), title: mt, title_en: mte,
        text: join2(m1, m2), text_en: m1e && m2e ? join2(m1e, m2e) : '', image: null, alt: '', alt_en: '',
      }],
      eventsTitle: s(it.programLabel), eventsTitle_en: s(en.programLabel), events,
      partnersTitle: s(it.partnersLabel), partnersTitle_en: s(en.partnersLabel),
      partners: (dbF ?? it.festivalPartners ?? []).map(n => ({ name: s(n), role: '', role_en: '', url: '', logo: null })),
      tone: 3, order: -10, published: true, archived: false,
    },
    skipped: unused(db, ['heroPara1', 'manifestoTitle', 'manifesto1', 'manifesto2', 'events', 'festivalPartners']),
  }
}

// Logo ridotto a 800 px e caricato come img/<sha256>.png (stessa regola di /api/admin/images: PUT condizionale, 412 = già presente)
// ponytail: sips esiste solo su macOS, come il resto di deploy/
async function uploadLogo(rel) {
  const { S3Client, PutObjectCommand } = await import('@aws-sdk/client-s3')
  const out = join(mkdtempSync(join(tmpdir(), 'assuml-v4-')), 'logo.png')
  execFileSync('sips', ['-Z', '800', '-s', 'format', 'png', join(ROOT, rel), '--out', out], { stdio: 'ignore' })
  const buf = readFileSync(out)
  const key = `img/${createHash('sha256').update(buf).digest('hex')}.png`
  const c = new S3Client({ endpoint: process.env.MINIO_ENDPOINT, region: 'us-east-1', forcePathStyle: true,
    credentials: { accessKeyId: process.env.MINIO_ACCESS_KEY, secretAccessKey: process.env.MINIO_SECRET_KEY } })
  try {
    await c.send(new PutObjectCommand({ Bucket: process.env.MINIO_BUCKET, Key: key, Body: buf, ContentType: 'image/png', ContentLength: buf.byteLength, IfNoneMatch: '*' }))
  } catch (e) {
    if (e?.$metadata?.httpStatusCode !== 412) throw e
  }
  return key
}

async function main() {
  const apply = process.argv.includes('--apply')
  const env = process.env.ENVN ?? ''
  if (!/^[a-z0-9]+$/.test(env)) throw new Error('ENVN mancante: usa sh deploy/projects-v4.sh <env> [--apply]')
  const loc = (l) => JSON.parse(readFileSync(join(ROOT, `src/locales/${l}.json`), 'utf8'))
  const it = loc('it'), en = loc('en')
  const build = { cisiamo: (db, c) => fromCisiamo(db, it.podcast, en.podcast, c), ramificazioni: (db, c) => fromRamificazioni(db, it.ramificazioni, en.ramificazioni, c) }
  const { PrismaClient } = await import('@prisma/client')
  const prisma = new PrismaClient()
  try {
    const rows = await prisma.project.findMany({ where: { slug: { in: SLUGS } } })
    const todo = []
    for (const slug of SLUGS) {
      const row = rows.find(r => r.slug === slug) ?? null
      if (row && !needsMigration(row.content)) { console.log(`${slug}: già nella forma comune, salto`); continue }
      const { content, skipped } = build[slug](row?.content, null)
      const norm = normalizeProject(content)
      if (!norm.ok) throw new Error(`${slug}: ${norm.error}`)
      console.log(`${slug}: ${row ? 'da convertire' : 'da creare'}; ${norm.value.sections.length} sezioni, ${norm.value.events.length} appuntamenti, ${norm.value.partners.length} partner, ${norm.value.links.length} link` +
        (skipped.length ? `; non mostrati dalla pagina storica (restano solo nel backup): ${skipped.join(', ')}` : ''))
      todo.push({ slug, row })
    }
    if (!todo.length) { console.log('niente da fare'); return }
    if (!apply) { console.log('prova a vuoto: nessuna scrittura. Rilancia con --apply'); return }
    const dir = join(homedir(), '.assuml-deploy', 'migrations', env)
    mkdirSync(dir, { recursive: true, mode: 0o700 })
    const file = join(dir, `${new Date().toISOString().replace(/[:.]/g, '-')}-projects-v4.json`)
    writeFileSync(file, JSON.stringify(rows, null, 1), { mode: 0o600 })
    console.log(`backup: ${file} (${rows.length} righe)`)
    for (const { slug, row } of todo) {
      const { content } = build[slug](row?.content, await uploadLogo(LOGOS[slug]))
      const norm = normalizeProject(content)
      if (!norm.ok) throw new Error(`${slug}: ${norm.error}`)
      if (row) {
        // stessa riga, nessuna cancellazione; se un admin ha salvato nel frattempo non si scrive
        const r = await prisma.project.updateMany({ where: { slug, updatedAt: row.updatedAt }, data: { content: norm.value } })
        if (r.count !== 1) throw new Error(`${slug}: modificato nel frattempo, rilancia lo script`)
      } else {
        await prisma.project.create({ data: { slug, content: norm.value } })
      }
      console.log(`${slug}: fatto (logo ${norm.value.cover})`)
    }
  } finally {
    await prisma.$disconnect()
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main().catch(e => { console.error(e.message); process.exit(1) })
