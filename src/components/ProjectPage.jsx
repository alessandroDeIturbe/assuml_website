import { notFound } from 'next/navigation'
import { prisma } from '@/lib/prisma'
import { SPECTRUM } from '@/lib/spectrum'
import { posterUri } from '@/lib/posters'
import { normalizeProject, hrefFor, parseYoutubeFeed } from '@/lib/projects.mjs'
import { imageUrl } from '@/lib/collections.mjs'
import { getLang } from '@/lib/lang'
import { tFor } from '@/lib/dict'
import { dateLocale, pickLang } from '@/lib/i18n.mjs'

// Template unico delle pagine progetto: /progetti/<slug>, /cisiamo, /ramificazioni. Legge il DB sul server, mai dal browser.
const focus = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FF4D4D] focus-visible:outline-offset-2'
const rule = 'border-b border-neutral-200 dark:border-neutral-800'
const ext = (u) => (/^https?:/.test(u) ? { target: '_blank', rel: 'noopener noreferrer' } : {})
const host = (u) => { try { return new URL(u).hostname } catch { return '' } }
const dateIt = (d, lang) => new Date(`${d}T12:00:00Z`).toLocaleDateString(dateLocale(lang), { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Zurich' })

function IconSpotify() {
  return (
    <svg viewBox="0 0 24 24" className="w-5 h-5" fill="currentColor" aria-hidden="true">
      <path d="M12 0C5.373 0 0 5.373 0 12s5.373 12 12 12 12-5.373 12-12S18.627 0 12 0zm5.516 17.307a.75.75 0 01-1.031.25c-2.822-1.724-6.376-2.114-10.563-1.158a.75.75 0 01-.336-1.462c4.582-1.049 8.514-.597 11.68 1.34a.75.75 0 01.25 1.03zm1.47-3.27a.937.937 0 01-1.287.308c-3.228-1.984-8.15-2.56-11.97-1.401a.937.937 0 11-.545-1.792c4.363-1.326 9.79-.683 13.494 1.598a.937.937 0 01.308 1.287zm.126-3.404C15.348 8.39 8.89 8.174 5.37 9.237a1.125 1.125 0 11-.653-2.154c4.064-1.233 10.826-1 14.844 1.42a1.125 1.125 0 01-1.449 1.73z"/>
    </svg>
  )
}
function IconYouTube() {
  return (
    <svg viewBox="0 0 24 24" className="w-5 h-5" fill="currentColor" aria-hidden="true">
      <path d="M23.498 6.186a3.016 3.016 0 00-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 00.502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 002.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 002.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z"/>
    </svg>
  )
}

// Bottoni in testata: colore e icona del marchio per Spotify e YouTube (testo nero: contrasto >= 4.5:1), neutro per il resto
function heroLook(url) {
  const h = host(url)
  if (h === 'open.spotify.com') return { cls: 'bg-[#1DB954] text-[#0A0A0A]', icon: <IconSpotify /> }
  if (h === 'www.youtube.com' || h === 'youtube.com' || h === 'youtu.be') return { cls: 'bg-[#FF0000] text-[#0A0A0A]', icon: <IconYouTube /> }
  return { cls: 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-900', icon: null }
}

// Solo progetti pubblicati e non archiviati; il contenuto si ripulisce di nuovo in lettura (URL e chiavi delle foto validati)
export async function loadProject(slug) {
  if (typeof slug !== 'string' || slug === 'statuto') return null
  const row = await prisma.project.findUnique({ where: { slug } }).catch(() => null)
  if (!row) return null
  const p = normalizeProject(row.content).value
  return p.published && !p.archived ? p : null
}

export async function projectMetadata(slug) {
  const lang = await getLang()
  const p = await loadProject(slug)
  return { title: p ? `${pickLang(p, 'name', lang)} — ASSUML` : 'Progetto — ASSUML', description: (p && pickLang(p, 'subtitle', lang)) || undefined }
}

// Ultimi episodi dal feed YouTube, letti dal server (niente proxy di terzi nel browser). null = nessun feed, [] = feed non raggiungibile
// ponytail: cache di 1 ora e timeout di 4 s, nessun tetto alla dimensione del feed (host fisso: youtube.com)
async function episodes(feed) {
  if (!feed) return null
  const r = await fetch(feed, { next: { revalidate: 3600 }, redirect: 'error', signal: AbortSignal.timeout(4000) }).catch(() => null)
  const xml = r?.ok ? await r.text().catch(() => '') : ''
  return parseYoutubeFeed(xml)
}

export default async function ProjectPage({ slug }) {
  const lang = await getLang()
  const t = tFor(lang)
  const p = await loadProject(slug)
  if (!p) notFound()
  const L = (o, k) => pickLang(o, k, lang)
  // tono scelto e tono vicino: la testata a campo di globals.css li legge da qui (come ToneRoot fa per le altre pagine)
  const i = p.tone
  const tone = SPECTRUM[i]
  const tone2 = SPECTRUM[i === SPECTRUM.length - 1 ? i - 1 : i + 1]
  const cover = imageUrl(p.cover)
  const hero = p.links.filter(l => l.hero)
  const links = p.links.filter(l => !l.hero)
  const eps = await episodes(p.feed)
  const dated = p.events.some(e => e.date)
  return (
    <div style={{ '--tone': tone, '--tone2': tone2, '--poster': posterUri(hrefFor(slug), tone, tone2) }}>
      <div className="max-w-6xl mx-auto px-6">
        <section className="py-20">
          {p.kicker && <p className="text-xs font-mono mb-8">{L(p, 'kicker')}</p>}
          {cover && <img src={cover} alt="" className="w-full max-w-[14rem] h-auto object-contain mb-8" />}
          <h1>{L(p, 'name')}</h1>
          {p.subtitle && <p className="mt-6 text-lg max-w-2xl leading-relaxed">{L(p, 'subtitle')}</p>}
          {hero.length > 0 && (
            <div className="mt-10 flex flex-wrap gap-3">
              {hero.map((l, k) => {
                const look = heroLook(l.url)
                return (
                  <a key={k} href={l.url} {...ext(l.url)} className={`inline-flex min-h-11 items-center gap-2 px-5 text-sm font-semibold hover:opacity-80 transition ${look.cls} ${focus}`}>
                    {look.icon}{L(l, 'label')}
                  </a>
                )
              })}
            </div>
          )}
        </section>

        {p.description && (
          <section className={`py-16 ${rule}`}>
            <div className="max-w-2xl text-lg leading-relaxed whitespace-pre-line">{L(p, 'description')}</div>
          </section>
        )}

        {eps && (
          <section className={`py-16 ${rule}`}>
            <h2>{t('progetti.episodi')}</h2>
            {eps.length === 0 ? (
              <p className="mt-8 text-sm font-mono">{t('progetti.episodiErrore')}</p>
            ) : (
              <ul className="mt-8 grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {eps.map(ep => (
                  <li key={ep.id}>
                    <a href={ep.url} target="_blank" rel="noopener noreferrer" className={`group block hover:opacity-90 transition ${focus}`}>
                      <img src={ep.thumb} alt="" loading="lazy" className="w-full aspect-video object-cover bg-neutral-200 dark:bg-neutral-800" />
                      {ep.date && <span className="block pt-3 text-xs font-mono">{dateIt(ep.date, lang)}</span>}
                      <span className="block text-sm font-semibold leading-snug line-clamp-2 text-neutral-900 dark:text-white">{ep.title}</span>
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        {p.sections.map((s, k) => {
          const src = imageUrl(s.image)
          return (
            <section key={k} className={`py-16 ${rule}`}>
              {s.kicker && <p className="text-xs font-mono mb-3">{L(s, 'kicker')}</p>}
              {s.title && <h2 className="whitespace-pre-line">{L(s, 'title')}</h2>}
              {src && <img src={src} alt={L(s, 'alt') || ''} loading="lazy" className="mt-8 w-full max-w-2xl h-auto" />}
              {s.text && <div className="mt-8 max-w-2xl text-base leading-relaxed whitespace-pre-line">{L(s, 'text')}</div>}
            </section>
          )
        })}

        {p.events.length > 0 && (
          <section className="band-tone py-14 md:py-20">
            <h2>{p.eventsTitle ? L(p, 'eventsTitle') : t('progetti.appuntamenti')}</h2>
            <ul className="mt-8 border-t-2 border-[#0A0A0A] divide-y-2 divide-[#0A0A0A]">
              {p.events.map((e, k) => (
                <li key={k} className={`py-4 grid gap-1 ${dated ? 'md:grid-cols-[14rem_1fr]' : ''}`}>
                  {dated && <span className="font-semibold">{e.date ? dateIt(e.date, lang) : t('progetti.dataDaDefinire')}</span>}
                  <span>
                    <span className="block font-display text-xl font-extrabold">{L(e, 'title')}</span>
                    {e.place && <span className="block">{L(e, 'place')}</span>}
                    {e.text && <span className="block mt-1 whitespace-pre-line">{L(e, 'text')}</span>}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}

        {p.partners.length > 0 && (
          <section className={`py-16 ${rule}`}>
            <h2>{p.partnersTitle ? L(p, 'partnersTitle') : t('progetti.partner')}</h2>
            <ul className="mt-8 flex flex-wrap gap-3">
              {p.partners.map((x, k) => {
                const logo = imageUrl(x.logo)
                const body = (
                  <>
                    {logo && <img src={logo} alt="" className="h-10 w-auto object-contain" />}
                    <span>
                      <span className="block">{x.name}{/^https?:/.test(x.url) && ' ↗'}</span>
                      {x.role && <span className="block text-xs font-mono font-normal">{L(x, 'role')}</span>}
                    </span>
                  </>
                )
                return (
                  <li key={k}>
                    {x.url
                      ? <a href={x.url} {...ext(x.url)} className={`inline-flex min-h-11 items-center gap-3 px-4 py-2 border-2 border-neutral-900 dark:border-white font-semibold text-neutral-900 dark:text-white hover:bg-neutral-100 dark:hover:bg-neutral-800 ${focus}`}>{body}</a>
                      : <span className="inline-flex min-h-11 items-center gap-3 px-4 py-2 border-2 border-neutral-300 dark:border-neutral-700 font-semibold">{body}</span>}
                  </li>
                )
              })}
            </ul>
          </section>
        )}

        {links.length > 0 && (
          <section className="py-16">
            <h2>{t('progetti.link')}</h2>
            <ul className="mt-8 space-y-3">
              {links.map((l, k) => (
                <li key={k}>
                  <a href={l.url} {...ext(l.url)} className={`inline-flex max-w-full [overflow-wrap:anywhere] min-h-11 items-center text-lg underline underline-offset-4 text-neutral-900 dark:text-white ${focus}`}>{L(l, 'label')}{/^https?:/.test(l.url) && ' ↗'}</a>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </div>
  )
}
