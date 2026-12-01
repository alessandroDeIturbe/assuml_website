import Link from 'next/link'
import { prisma } from '@/lib/prisma'
import AdminEditLink from '@/components/AdminEditLink'
import { getLang } from '@/lib/lang'
import { tFor } from '@/lib/dict'
import { pickLang, dateLocale } from '@/lib/i18n.mjs'
import { imageUrl } from '@/lib/collections.mjs'
import { listProjects } from '@/lib/projects.mjs'
import { SPECTRUM } from '@/lib/spectrum'

export const metadata = { title: 'Eventi — ASSUML' }
export const dynamic = 'force-dynamic'

const ZH = { timeZone: 'Europe/Zurich' }
const DAY = 86400000
const focus = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FF4D4D] focus-visible:outline-offset-2'

async function load() {
  const [events, rows] = await Promise.all([
    prisma.event.findMany({ where: { active: true }, orderBy: { date: 'asc' } }).catch(() => []),
    prisma.project.findMany({ select: { slug: true, content: true, updatedAt: true } }).catch(() => []),
  ])
  return { events, projects: listProjects(rows).filter(p => p.published && !p.archived) }
}

// Etichetta del progetto collegato: campo pieno nel tono del progetto, testo nero (regola "Field Not Text"), link alla sua pagina
function ProjectTag({ p, lang }) {
  if (!p) return null
  return (
    <Link href={p.href} className={`inline-flex min-h-11 items-center px-3 text-[13px] font-semibold text-[#0A0A0A] hover:underline underline-offset-4 ${focus}`} style={{ background: SPECTRUM[p.tone] ?? SPECTRUM[4] }}>
      {lang === 'en' && p.name_en ? p.name_en : p.name}
    </Link>
  )
}

// Programma: "prossimo appuntamento" a campo di tono con data enorme in sovrastampa sfalsata e foto B/N (Tonhalle, Kunsthalle Zürich),
// poi righe filettate per mese con la colonna data (Moods), infine l'archivio dei passati chiuso in un <details>
export default async function EventiPage() {
  const [{ events, projects }, lang] = await Promise.all([load(), getLang()])
  const t = tFor(lang)
  const loc = dateLocale(lang)
  const now = Date.now()
  // un evento resta tra i prossimi fino a un giorno dopo l'inizio (serate che finiscono dopo mezzanotte)
  const upcoming = events.filter(ev => new Date(ev.date).getTime() >= now - DAY)
  const past = events.filter(ev => new Date(ev.date).getTime() < now - DAY).reverse().slice(0, 24)
  const next = upcoming[0] ?? null
  const proj = (slug) => projects.find(p => p.slug === slug) ?? null
  const fmt = (d, o) => new Date(d).toLocaleString(loc, { ...o, ...ZH }).replace('.', '')
  const day = (d) => fmt(d, { day: '2-digit' })
  const mon = (d) => fmt(d, { month: 'short' })
  const full = (d) => new Date(d).toLocaleString(loc, { dateStyle: 'full', timeStyle: 'short', ...ZH })
  const months = []
  for (const ev of upcoming.slice(1)) {
    const k = new Date(ev.date).toLocaleDateString(loc, { month: 'long', year: 'numeric', ...ZH })
    if (months.at(-1)?.k === k) months.at(-1).list.push(ev)
    else months.push({ k, list: [ev] })
  }
  const nextCover = next ? imageUrl(next.images?.[0]) : null

  return (
    <div className="max-w-6xl mx-auto px-6">
      <section className="py-20">
        <h1>{t('eventi.title')} <AdminEditLink href="/admin/eventi" title={t('eventi.manage')} /></h1>
        <p className="mt-6 text-base max-w-xl">{t('eventi.intro')}</p>
      </section>

      {!next ? (
        <section className="py-16" aria-labelledby="ev-empty">
          <h2 id="ev-empty" className="text-2xl md:text-3xl break-words">{t('eventi.empty')}</h2>
          <p className="mt-4 max-w-xl">{t('eventi.emptyHint')}</p>
          {projects.length > 0 && (
            <>
              <p className="mt-8 text-sm font-semibold">{t('eventi.emptyProjects')}</p>
              <ul className="mt-3 flex flex-wrap gap-2">{projects.map(p => <li key={p.slug}><ProjectTag p={p} lang={lang} /></li>)}</ul>
            </>
          )}
        </section>
      ) : (
        <section className="band-tone py-12 md:py-16" aria-labelledby="ev-next">
          <div className="grid md:grid-cols-12 gap-8 items-end">
            <div className="md:col-span-7 space-y-5 min-w-0">
              <p className="text-sm font-semibold uppercase tracking-wide">{t('eventi.next')}</p>
              <p aria-hidden="true" className="mm-misregister font-display font-black uppercase leading-[0.85] [font-variation-settings:'wdth'_62] text-[clamp(5rem,22vw,11rem)]">{day(next.date)} {mon(next.date)}</p>
              <time dateTime={new Date(next.date).toISOString()} className="inline-block bg-[#0A0A0A] text-white px-3 py-1 text-sm font-semibold">{full(next.date)}</time>
              <h2 id="ev-next" className="text-3xl md:text-5xl break-words">
                <Link href={`/eventi/${next.id}`} className={`hover:underline underline-offset-4 ${focus}`}>{pickLang(next, 'title', lang)}</Link>
              </h2>
              <p className="text-base">{[pickLang(next, 'tipo', lang), next.luogo].filter(Boolean).join(' · ')}</p>
              <div className="flex flex-wrap items-center gap-3">
                <Link href={`/eventi/${next.id}`} className={`inline-flex min-h-11 items-center px-5 bg-[#0A0A0A] text-white text-sm font-semibold ${focus}`}>{t('eventi.details')}<span className="sr-only">: {pickLang(next, 'title', lang)}</span> →</Link>
                <ProjectTag p={proj(next.project)} lang={lang} />
              </div>
            </div>
            {nextCover && (
              <div className="md:col-span-5 relative aspect-[4/5] overflow-hidden bg-[#F5F5F5] dark:bg-[#1A1A1A]">
                {/* copertina al naturale e intera (spesso è una locandina): niente bianco e nero né mezzitoni */}
                <img src={nextCover} alt="" className="absolute inset-0 w-full h-full object-contain" />
              </div>
            )}
          </div>
        </section>
      )}

      {months.length > 0 && (
        <section className="py-16" aria-labelledby="ev-program">
          <h2 id="ev-program" className="text-2xl md:text-3xl break-words">{t('eventi.program')}</h2>
          {months.map(g => (
            <div key={g.k} className="mt-10">
              <h3 className="pb-2 text-sm font-semibold uppercase tracking-wide border-b-2 border-[#0A0A0A] dark:border-white">{g.k}</h3>
              <ul>
                {g.list.map(ev => {
                  const cover = imageUrl(ev.images?.[0])
                  return (
                    <li key={ev.id} className="grid grid-cols-[5.5rem_minmax(0,1fr)] md:grid-cols-[9rem_minmax(0,1fr)_14rem] gap-x-5 md:gap-x-8 gap-y-3 py-6 border-b-2 border-[#0A0A0A] dark:border-white">
                      <p aria-hidden="true" className="leading-none">
                        <span className="mm-misregister block font-display font-black uppercase [font-variation-settings:'wdth'_62] text-[clamp(3rem,9vw,5rem)]">{day(ev.date)}</span>
                        <span className="block mt-1 text-sm font-semibold uppercase">{fmt(ev.date, { weekday: 'short' })} · {mon(ev.date)}</span>
                      </p>
                      <div className="min-w-0 space-y-2">
                        <h4 className="font-display font-extrabold text-xl md:text-2xl leading-tight break-words">
                          <Link href={`/eventi/${ev.id}`} className={`hover:underline underline-offset-4 ${focus}`}>{pickLang(ev, 'title', lang)}</Link>
                        </h4>
                        <p className="sr-only">{full(ev.date)}</p>
                        <p className="text-sm">{[fmt(ev.date, { hour: '2-digit', minute: '2-digit' }), pickLang(ev, 'tipo', lang), ev.luogo].filter(Boolean).join(' · ')}</p>
                        <ProjectTag p={proj(ev.project)} lang={lang} />
                      </div>
                      {cover && <img src={cover} alt="" loading="lazy" className="hidden md:block w-full aspect-[4/3] object-cover bg-neutral-100 dark:bg-neutral-800" />}
                    </li>
                  )
                })}
              </ul>
            </div>
          ))}
        </section>
      )}

      {past.length > 0 && (
        <section className="py-16">
          <details>
            <summary className={`min-h-11 flex items-center cursor-pointer ${focus}`}><h2 className="text-2xl md:text-3xl">{t('eventi.past', { n: past.length })}</h2></summary>
            <ul className="mt-6">
              {past.map(ev => (
                <li key={ev.id} className="border-t border-neutral-300 dark:border-neutral-700">
                  <Link href={`/eventi/${ev.id}`} className={`flex flex-wrap gap-x-6 min-h-11 py-3 items-center hover:underline underline-offset-4 ${focus}`}>
                    <span className="w-28 shrink-0 text-sm tabular-nums">{new Date(ev.date).toLocaleDateString(loc, { day: '2-digit', month: '2-digit', year: 'numeric', ...ZH })}</span>
                    <span className="font-semibold">{pickLang(ev, 'title', lang)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </details>
        </section>
      )}
    </div>
  )
}
