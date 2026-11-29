import { prisma } from '@/lib/prisma'
import { getLang } from '@/lib/lang'
import { tFor } from '@/lib/dict'
import { pickLang } from '@/lib/i18n.mjs'
import { imageUrl } from '@/lib/collections.mjs'

export const metadata = { title: 'Convenzioni — ASSUML' }
export const dynamic  = 'force-dynamic'

async function getConvenzioni() {
  try {
    return await prisma.convention.findMany({ where: { active: true }, orderBy: { createdAt: 'desc' } })
  } catch { return [] }
}

export default async function ConvenzioniPage() {
  const [items, lang] = await Promise.all([getConvenzioni(), getLang()])
  const t = tFor(lang)

  return (
    <div className="max-w-6xl mx-auto px-6">

      <section className="py-20 border-b border-neutral-200 dark:border-neutral-800">
        <h1 className="text-[clamp(2.25rem,12vw,3.75rem)] tracking-tight text-neutral-900 dark:text-white leading-none">
          {t('convenzioni.title')}
        </h1>
        <p className="mt-6 text-neutral-500 dark:text-neutral-400 text-base max-w-xl">{t('convenzioni.intro')}</p>
      </section>

      <section className="py-16 divide-y divide-neutral-200 dark:divide-neutral-800">
        {items.length === 0 ? (
          <div className="py-24 text-center">
            <p className="font-mono text-sm">{t('convenzioni.empty')}</p>
            <p className="font-mono text-xs mt-2">{t('convenzioni.emptyHint')}</p>
          </div>
        ) : items.map(item => {
          const title = pickLang(item, 'title', lang)
          const sub = pickLang(item, 'subtitle', lang)
          const imgs = (item.images ?? []).map(imageUrl).filter(Boolean)
          return (
            <article key={item.id} className="py-10 grid md:grid-cols-[1fr_1fr] gap-8 items-start">
              <div>
                {imgs[0] && (
                  <div className="aspect-video bg-neutral-100 dark:bg-neutral-800 overflow-hidden mb-4">
                    <img src={imgs[0]} alt={t('convenzioni.photo', { title, n: 1 })} loading="lazy" className="w-full h-full object-cover" />
                  </div>
                )}
                {imgs.length > 1 && (
                  <ul className="grid grid-cols-3 gap-2 mb-6">
                    {imgs.slice(1).map((src, i) => (
                      <li key={src}><img src={src} alt={t('convenzioni.photo', { title, n: i + 2 })} loading="lazy" className="w-full aspect-square object-cover bg-neutral-100 dark:bg-neutral-800" /></li>
                    ))}
                  </ul>
                )}
                <h2 className="font-display uppercase font-extrabold [font-variation-settings:'wdth'_78]">{title}</h2>
              </div>
              <div>
                {sub && <p className="text-sm whitespace-pre-line">{sub}</p>}
              </div>
            </article>
          )
        })}
      </section>

      <section className="band-ink py-14 md:py-20">
        <div className="max-w-4xl">
          <p className="text-sm text-white">
            {t('convenzioni.add')}{' '}
            <a href="mailto:studenti@conservatorio.ch" className="underline hover:opacity-75 transition">studenti@conservatorio.ch</a>
          </p>
        </div>
      </section>
    </div>
  )
}
