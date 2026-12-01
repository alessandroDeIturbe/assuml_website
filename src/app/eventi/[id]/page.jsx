import Link from 'next/link'
import { notFound } from 'next/navigation'
import { prisma } from '@/lib/prisma'
import { getLang } from '@/lib/lang'
import { tFor } from '@/lib/dict'
import { pickLang, dateLocale } from '@/lib/i18n.mjs'
import { imageUrl } from '@/lib/collections.mjs'
import { listProjects } from '@/lib/projects.mjs'
import MapEmbed from '@/components/MapEmbed'

export const dynamic = 'force-dynamic'

const ZH = { timeZone: 'Europe/Zurich' }
const focus = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FF4D4D] focus-visible:outline-offset-2'

// Solo eventi visibili; un id fuori formato non arriva al DB
async function load(id) {
  if (typeof id !== 'string' || !id || id.length > 64) return null
  return prisma.event.findFirst({ where: { id, active: true } }).catch(() => null)
}

export async function generateMetadata({ params }) {
  const { id } = await params
  const [ev, lang] = await Promise.all([load(id), getLang()])
  return { title: ev ? `${pickLang(ev, 'title', lang)} — ASSUML` : 'Evento — ASSUML' }
}

export default async function EventoPage({ params }) {
  const { id } = await params
  const [ev, lang] = await Promise.all([load(id), getLang()])
  if (!ev) notFound()
  const t = tFor(lang)
  const loc = dateLocale(lang)
  const [rows, others] = await Promise.all([
    prisma.project.findMany({ select: { slug: true, content: true, updatedAt: true } }).catch(() => []),
    prisma.event.findMany({ where: { active: true, id: { not: ev.id }, date: { gte: new Date() } }, orderBy: { date: 'asc' }, take: 3 }).catch(() => []),
  ])
  const project = ev.project ? listProjects(rows).find(p => p.slug === ev.project && p.published && !p.archived) ?? null : null
  const title = pickLang(ev, 'title', lang)
  const tipo = pickLang(ev, 'tipo', lang)
  const desc = pickLang(ev, 'description', lang)
  const full = (d) => new Date(d).toLocaleString(loc, { dateStyle: 'full', timeStyle: 'short', ...ZH })
  const short = (d) => new Date(d).toLocaleDateString(loc, { day: '2-digit', month: 'short', ...ZH }).replace('.', '')
  const imgs = (ev.images ?? []).map(imageUrl).filter(Boolean)

  return (
    <div className="max-w-6xl mx-auto px-6">
      <section className="py-20">
        <Link href="/eventi" className={`inline-flex min-h-11 items-center text-sm font-semibold underline underline-offset-4 ${focus}`}>← {t('eventi.back')}</Link>
        <h1>{title}</h1>
        <p className="mt-6 text-lg">{full(ev.date)}{ev.luogo ? ` · ${ev.luogo}` : ''}</p>
        {tipo && <p className="mt-2 text-sm font-semibold uppercase tracking-wide">{tipo}</p>}
        {project && (
          <p className="mt-4">
            <Link href={project.href} className={`inline-flex min-h-11 items-center px-4 bg-[#0A0A0A] text-white text-sm font-semibold ${focus}`}>{t('eventi.project')}: {lang === 'en' && project.name_en ? project.name_en : project.name} →</Link>
          </p>
        )}
      </section>

      {ev.address?.trim() && (
        <section className="py-12 border-b border-neutral-200 dark:border-neutral-800" aria-labelledby="ev-where">
          <h2 id="ev-where" className="text-2xl md:text-3xl break-words">{t('eventi.where')}</h2>
          <p className="mt-4 text-lg break-words">{[ev.luogo, ev.address].filter(Boolean).join(' · ')}</p>
          <div className="mt-6 max-w-3xl">
            <MapEmbed address={ev.address} title={t('eventi.mapTitle', { address: ev.address })} showLabel={t('eventi.mapShow')} notice={t('eventi.mapNotice')} openLabel={t('eventi.mapOpen')} newTabSr={t('eventi.mapNewTab')} />
          </div>
        </section>
      )}

      {imgs.length > 0 && (
        <section className="py-12 border-b border-neutral-200 dark:border-neutral-800">
          {/* Foto intere nelle loro proporzioni (spesso sono locandine): la prima a tutta larghezza, le altre su 2 colonne CSS
              (nessun vuoto tra foto di altezze diverse). Tetto 80svh: una locandina verticale resta intera nello schermo. */}
          <ul className="sm:columns-2 sm:gap-4">
            {imgs.map((src, i) => (
              <li key={src} className={`mb-4 break-inside-avoid ${i === 0 ? '[column-span:all]' : ''}`}>
                <img src={src} alt={t('eventi.photo', { title, n: i + 1 })} loading={i === 0 ? 'eager' : 'lazy'} className="block w-full h-auto max-h-[80svh] object-contain bg-[#F5F5F5] dark:bg-[#1A1A1A]" />
              </li>
            ))}
          </ul>
        </section>
      )}

      {desc && (
        <section className="py-16">
          <div className="max-w-2xl text-lg leading-relaxed whitespace-pre-line">{desc}</div>
        </section>
      )}

      {others.length > 0 && (
        <section className="py-16" aria-labelledby="ev-more">
          <h2 id="ev-more" className="text-2xl md:text-3xl break-words">{t('eventi.more')}</h2>
          <ul className="rule-grid mt-8 sm:grid-cols-3">
            {others.map(o => (
              <li key={o.id}>
                <Link href={`/eventi/${o.id}`} className={`block h-full p-5 hover:underline underline-offset-4 ${focus}`}>
                  <span aria-hidden="true" className="mm-misregister block font-display font-black uppercase leading-none [font-variation-settings:'wdth'_62] text-5xl">{short(o.date)}</span>
                  <span className="sr-only">{full(o.date)}: </span>
                  <span className="block mt-3 font-semibold break-words">{pickLang(o, 'title', lang)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
