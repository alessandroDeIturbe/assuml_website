import { prisma } from '@/lib/prisma'
import { getLang } from '@/lib/lang'
import { tFor } from '@/lib/dict'
import { pickLang } from '@/lib/i18n.mjs'
import { imageUrl, mapsUrl } from '@/lib/collections.mjs'
import { SPECTRUM } from '@/lib/spectrum'
import HandMark from '@/components/mixed/HandMark'

export const metadata = { title: 'Convenzioni — ASSUML' }
export const dynamic = 'force-dynamic'

const focus = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FF4D4D] focus-visible:outline-offset-2'

async function getConvenzioni() {
  try {
    return await prisma.convention.findMany({ where: { active: true }, orderBy: [{ order: 'asc' }, { createdAt: 'desc' }] })
  } catch { return [] }
}

// Griglia a filetti di schede: locandina intera al naturale, agevolazione in evidenza con un segno a mano, indirizzo verso Google Maps
export default async function ConvenzioniPage() {
  const [items, lang] = await Promise.all([getConvenzioni(), getLang()])
  const t = tFor(lang)

  return (
    <div className="max-w-6xl mx-auto px-6">
      <section className="py-20">
        <h1>{t('convenzioni.title')}</h1>
        <p className="mt-6 text-base max-w-xl">{t('convenzioni.intro')}</p>
      </section>

      <section className="py-16" aria-label={t('convenzioni.title')}>
        {items.length === 0 ? (
          <div className="py-16">
            <p className="text-lg font-semibold">{t('convenzioni.empty')}</p>
            <p className="mt-2 text-sm">{t('convenzioni.emptyHint')}</p>
          </div>
        ) : (
          <ul className="rule-grid sm:grid-cols-2 lg:grid-cols-3">
            {items.map((item, i) => {
              const title = pickLang(item, 'title', lang)
              const sub = pickLang(item, 'subtitle', lang)
              const imgs = (item.images ?? []).map(imageUrl).filter(Boolean)
              const map = mapsUrl(item.address)
              return (
                <li key={item.id} className="flex flex-col">
                  {/* locandina intera, al naturale, in un riquadro 4:5 uguale per tutte le schede (le locandine caricate sono 4:5 o A4) */}
                  {imgs[0] ? (
                    <div className="relative aspect-[4/5] bg-[#F5F5F5] dark:bg-[#1A1A1A]">
                      <img src={imgs[0]} alt={t('convenzioni.photo', { title, n: 1 })} loading="lazy" className="absolute inset-0 w-full h-full object-contain" />
                    </div>
                  ) : (
                    <div className="mm-grain aspect-[4/5] flex items-center justify-center p-6" style={{ background: SPECTRUM[(i * 2 + 6) % SPECTRUM.length] }}>
                      <span aria-hidden="true" className="font-display font-black uppercase text-center leading-[0.9] text-[#0A0A0A] break-words [font-variation-settings:'wdth'_62] text-[clamp(2rem,6vw,3.25rem)]">{title}</span>
                    </div>
                  )}
                  <article className="flex-1 p-5 space-y-3">
                    <h2 className="text-2xl break-words">{title}</h2>
                    {sub && (
                      <div className="relative inline-block max-w-full pb-3">
                        <p className="text-lg font-semibold leading-snug whitespace-pre-line">{sub}</p>
                        <HandMark className="absolute left-0 bottom-0 w-full max-w-[14rem] h-3 text-[#FF4D4D]" />
                      </div>
                    )}
                    {map && (
                      <p>
                        <a href={map} target="_blank" rel="noopener noreferrer" className={`inline-flex min-h-11 items-center gap-2 text-sm underline underline-offset-4 hover:opacity-75 ${focus}`}>
                          <span className="break-words">{item.address}</span><span aria-hidden="true">↗</span><span className="sr-only"> {t('convenzioni.mapSr')}</span>
                        </a>
                      </p>
                    )}
                    {imgs.length > 1 && (
                      <ul className="grid grid-cols-3 gap-2 pt-2">
                        {imgs.slice(1).map((src, k) => (
                          <li key={src}><img src={src} alt={t('convenzioni.photo', { title, n: k + 2 })} loading="lazy" className="w-full aspect-square object-contain bg-[#F5F5F5] dark:bg-[#1A1A1A]" /></li>
                        ))}
                      </ul>
                    )}
                  </article>
                </li>
              )
            })}
          </ul>
        )}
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
