import { notFound, redirect } from 'next/navigation'
import { prisma } from '@/lib/prisma'
import { SPECTRUM } from '@/lib/spectrum'
import { posterUri } from '@/lib/posters'
import { LEGACY, normalizeProject } from '@/lib/projects.mjs'
import { getLang } from '@/lib/lang'
import { tFor } from '@/lib/dict'
import { dateLocale } from '@/lib/i18n.mjs'
import { pickLang } from '@/lib/i18n.mjs'

export const dynamic = 'force-dynamic'

// Solo progetti generici pubblicati e non archiviati; il contenuto si ripulisce di nuovo in lettura (URL solo http/https)
async function load(slug) {
  if (typeof slug !== 'string' || slug === 'statuto') return null
  const row = await prisma.project.findUnique({ where: { slug } }).catch(() => null)
  if (!row) return null
  const p = normalizeProject(row.content).value
  return p.published && !p.archived ? p : null
}

export async function generateMetadata({ params }) {
  const { slug } = await params
  const p = Object.hasOwn(LEGACY, slug) ? null : await load(slug)
  return { title: p ? `${p.name} — ASSUML` : 'Progetto — ASSUML', description: p?.subtitle || undefined }
}

const dateIt = (d, lang) => new Date(`${d}T12:00:00Z`).toLocaleDateString(dateLocale(lang), { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Zurich' })

export default async function ProjectPage({ params }) {
  const lang = await getLang()
  const t = tFor(lang)
  const { slug } = await params
  if (Object.hasOwn(LEGACY, slug)) redirect(LEGACY[slug].href)
  const p = await load(slug)
  if (!p) notFound()
  // tono scelto e tono vicino: la testata a campo di globals.css li legge da qui (come ToneRoot fa per le altre pagine)
  const i = p.tone
  const tone = SPECTRUM[i]
  const tone2 = SPECTRUM[i === SPECTRUM.length - 1 ? i - 1 : i + 1]
  return (
    <div style={{ '--tone': tone, '--tone2': tone2, '--poster': posterUri('/progetti', tone, tone2) }}>
      <div className="max-w-6xl mx-auto px-6">
        <section className="py-20">
          <h1>{pickLang(p, 'name', lang)}</h1>
          {p.subtitle && <p className="mt-6 text-lg max-w-2xl leading-relaxed">{pickLang(p, 'subtitle', lang)}</p>}
        </section>

        {p.description && (
          <section className="py-16 border-b border-neutral-200 dark:border-neutral-800">
            <div className="max-w-2xl text-lg leading-relaxed whitespace-pre-line">{pickLang(p, 'description', lang)}</div>
          </section>
        )}

        {p.sections.map((s, k) => (
          <section key={k} className="py-16 border-b border-neutral-200 dark:border-neutral-800">
            {s.title && <h2>{s.title}</h2>}
            {s.text && <div className="mt-8 max-w-2xl text-base leading-relaxed whitespace-pre-line">{s.text}</div>}
          </section>
        ))}

        {p.events.length > 0 && (
          <section className="band-tone py-14 md:py-20">
            <h2>{t('progetti.appuntamenti')}</h2>
            <ul className="mt-8 border-t-2 border-[#0A0A0A] divide-y-2 divide-[#0A0A0A]">
              {p.events.map((e, k) => (
                <li key={k} className="py-4 grid gap-1 md:grid-cols-[14rem_1fr]">
                  <span className="font-semibold">{e.date ? dateIt(e.date, lang) : t('progetti.dataDaDefinire')}</span>
                  <span>
                    <span className="block font-display text-xl font-extrabold">{e.title}</span>
                    {e.place && <span className="block">{e.place}</span>}
                    {e.text && <span className="block mt-1 whitespace-pre-line">{e.text}</span>}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}

        {p.partners.length > 0 && (
          <section className="py-16 border-b border-neutral-200 dark:border-neutral-800">
            <h2>{t('progetti.partner')}</h2>
            <ul className="mt-8 flex flex-wrap gap-3">
              {p.partners.map((x, k) => (
                <li key={k}>
                  {x.url
                    ? <a href={x.url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center px-4 border-2 border-neutral-900 dark:border-white font-semibold text-neutral-900 dark:text-white hover:bg-neutral-100 dark:hover:bg-neutral-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FF4D4D] focus-visible:outline-offset-2">{x.name} ↗</a>
                    : <span className="inline-flex min-h-11 items-center px-4 border-2 border-neutral-300 dark:border-neutral-700 font-semibold">{x.name}</span>}
                </li>
              ))}
            </ul>
          </section>
        )}

        {p.links.length > 0 && (
          <section className="py-16">
            <h2>{t('progetti.link')}</h2>
            <ul className="mt-8 space-y-3">
              {p.links.map((l, k) => (
                <li key={k}>
                  <a href={l.url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center text-lg underline underline-offset-4 text-neutral-900 dark:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FF4D4D] focus-visible:outline-offset-2">{l.label} ↗</a>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </div>
  )
}
