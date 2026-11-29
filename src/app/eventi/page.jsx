import Link from 'next/link'
import { prisma } from '@/lib/prisma'
import AdminEditLink from '@/components/AdminEditLink'
import { getLang } from '@/lib/lang'
import { tFor } from '@/lib/dict'
import { pickLang, dateLocale } from '@/lib/i18n.mjs'
import { imageUrl } from '@/lib/collections.mjs'

export const metadata = { title: 'Eventi — ASSUML' }
export const dynamic  = 'force-dynamic'

async function getEvents() {
  try {
    return await prisma.event.findMany({ where: { active: true }, orderBy: { date: 'asc' } })
  } catch { return [] }
}

const ZH = { timeZone: 'Europe/Zurich' }

export default async function EventiPage() {
  const [eventi, lang] = await Promise.all([getEvents(), getLang()])
  const t = tFor(lang)
  const loc = dateLocale(lang)

  return (
    <div className="max-w-6xl mx-auto px-6">

      <section className="py-20">
        <h1>
          {t('eventi.title')} <AdminEditLink href="/admin/eventi" title={t('eventi.manage')} />
        </h1>
        <p className="mt-6 text-base max-w-xl">{t('eventi.intro')}</p>
      </section>

      <section className="py-16 border-b border-neutral-200 dark:border-neutral-800">
        {eventi.length === 0 ? (
          <div className="py-24 text-center">
            <p className="text-neutral-500 dark:text-neutral-500 font-mono text-sm">{t('eventi.empty')}</p>
            <p className="text-neutral-400 dark:text-neutral-600 font-mono text-xs mt-2">{t('eventi.emptyHint')}</p>
          </div>
        ) : (
          <div className="divide-y divide-neutral-200 dark:divide-neutral-800">
            {eventi.map((ev) => {
              const d = new Date(ev.date)
              const title = pickLang(ev, 'title', lang)
              const tipo = pickLang(ev, 'tipo', lang)
              const desc = pickLang(ev, 'description', lang)
              const cover = imageUrl(ev.images?.[0])
              return (
                <article key={ev.id} className="py-8 grid md:grid-cols-[180px_1fr_auto] gap-6 md:gap-10 items-start">
                  <div>
                    <p className="font-display font-extrabold text-2xl leading-none text-neutral-900 dark:text-white uppercase" style={{ fontVariationSettings: "'wdth' 70" }}>
                      {d.toLocaleDateString(loc, { day: '2-digit', ...ZH })}
                    </p>
                    <p className="text-xs font-mono text-neutral-500 dark:text-neutral-500 mt-1">
                      {d.toLocaleDateString(loc, { month: 'short', ...ZH }).toUpperCase()} {d.toLocaleDateString(loc, { year: 'numeric', ...ZH })}
                    </p>
                  </div>
                  <div className="space-y-2 min-w-0">
                    {tipo && (
                      <span className="text-[10px] font-mono uppercase tracking-widest px-2 py-0.5 border border-[#FF4D4D]/40 text-[#FF4D4D] inline-block">{tipo}</span>
                    )}
                    <h2 className="font-semibold text-lg text-neutral-900 dark:text-white leading-tight block">
                      <Link href={`/eventi/${ev.id}`} className="hover:underline underline-offset-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FF4D4D] focus-visible:outline-offset-2">{title}</Link>
                    </h2>
                    {ev.luogo && <p className="text-sm text-neutral-500 dark:text-neutral-500 font-mono">{ev.luogo}</p>}
                    {desc && <p className="text-sm text-neutral-600 dark:text-neutral-400 mt-3 line-clamp-3 whitespace-pre-line">{desc}</p>}
                    <Link href={`/eventi/${ev.id}`} className="inline-flex min-h-11 items-center text-sm font-semibold underline underline-offset-4 text-neutral-900 dark:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FF4D4D] focus-visible:outline-offset-2">
                      {t('eventi.details')}<span className="sr-only">: {title}</span> →
                    </Link>
                  </div>
                  {cover && <img src={cover} alt="" loading="lazy" className="w-full md:w-48 aspect-[4/3] object-cover bg-neutral-100 dark:bg-neutral-800" />}
                </article>
              )
            })}
          </div>
        )}
      </section>
    </div>
  )
}
