import { prisma } from '@/lib/prisma'
import { STATUTO_SLUG, parseStatuto, currentVersion } from '@/lib/statuto.mjs'
import { getLang } from '@/lib/lang'
import { tFor } from '@/lib/dict'
import { pickLang, dateLocale } from '@/lib/i18n.mjs'
import { imageUrl, initials } from '@/lib/collections.mjs'

export const metadata = { title: 'Associazione — ASSUML' }
export const dynamic = 'force-dynamic'

const linkCls = 'inline-block text-sm font-mono underline underline-offset-4 hover:text-[#00CFCF] transition'

export default async function AssociazionePage() {
  const lang = await getLang()
  const t = tFor(lang)
  const committee = await prisma.committeeMember
    .findMany({ where: { active: true }, orderBy: [{ order: 'asc' }, { createdAt: 'asc' }] })
    .catch(() => [])
  const statutoRow = await prisma.project.findUnique({ where: { slug: STATUTO_SLUG }, select: { content: true } }).catch(() => null)
  const statuto = currentVersion(parseStatuto(statutoRow?.content))
  const statutoDate = statuto ? new Date(statuto.uploadedAt).toLocaleDateString(dateLocale(lang), { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Zurich' }) : ''

  return (
    <div className="max-w-6xl mx-auto px-6">

      <section className="py-20">
        <h1>{t('associazione.title')}</h1>
        <p className="mt-6 text-lg max-w-2xl leading-relaxed">{t('associazione.intro')}</p>
      </section>

      {/* Visione */}
      <section className="band-ink py-14 md:py-20">
        <h2>{t('associazione.vision')}</h2>
        <blockquote className="pull-quote mt-8">{t('associazione.quote')}</blockquote>
        <div className="space-y-4 text-white text-base leading-relaxed mt-8">
          <p>{t('associazione.visionText')}</p>
        </div>
      </section>

      {/* Statuto */}
      <section className="py-16 border-b border-neutral-200 dark:border-neutral-800">
        <h2>{t('associazione.statute')}</h2>
        <div className="mt-8 text-sm leading-relaxed space-y-3 max-w-2xl">
          <p>{t('associazione.statuteText')}</p>
          {statuto ? (
            <a href="/api/statuto" className={linkCls}>{t('associazione.download', { date: statutoDate })}</a>
          ) : (
            <a href="/documents/statuto_AS_v151208_def.pdf" target="_blank" rel="noopener noreferrer" className={linkCls}>{t('associazione.read')}</a>
          )}
        </div>
      </section>

      {/* Comitato: foto accanto al nome, altrimenti le iniziali */}
      <section className="py-16 border-b border-neutral-200 dark:border-neutral-800">
        <h2>{t('associazione.committee', { year: new Date().getFullYear() })}</h2>
        {committee.length === 0 ? (
          <p className="text-sm font-mono text-neutral-500 dark:text-neutral-500 mt-8">{t('associazione.committeeEmpty')}</p>
        ) : (
          <ul className="mt-10 divide-y divide-neutral-200 dark:divide-neutral-800">
            {committee.map(m => {
              const photo = imageUrl(m.photoKey)
              return (
                <li key={m.id} className="py-6 grid grid-cols-[4rem_minmax(0,1fr)] md:grid-cols-[4rem_150px_minmax(0,1fr)] gap-x-6 md:gap-x-10 gap-y-1 items-center">
                  {photo
                    ? <img src={photo} alt="" width={64} height={64} loading="lazy" className="row-span-2 md:row-span-1 w-16 h-16 object-cover bg-neutral-100 dark:bg-neutral-800" />
                    : <span aria-hidden="true" className="row-span-2 md:row-span-1 w-16 h-16 flex items-center justify-center bg-neutral-900 dark:bg-white text-white dark:text-neutral-900 font-display font-extrabold text-lg">{initials(m.name)}</span>}
                  <span className="font-display uppercase font-extrabold text-sm tracking-tighter text-neutral-900 dark:text-white" style={{ fontVariationSettings: "'wdth' 78" }}>
                    {pickLang(m, 'role', lang)}
                  </span>
                  <div className="min-w-0">
                    <span className="text-base font-semibold text-neutral-900 dark:text-white block">{m.name}</span>
                    {m.email && (
                      <a href={`mailto:${m.email}`} className="text-xs font-mono text-neutral-500 dark:text-neutral-500 hover:text-[#00CFCF] transition mt-1 inline-block break-all">{m.email}</a>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </section>

    </div>
  )
}
