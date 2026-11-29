import { prisma } from '@/lib/prisma'
import { getLang } from '@/lib/lang'
import { tFor } from '@/lib/dict'
import { pickLang } from '@/lib/i18n.mjs'
import { imageUrl, formatChf } from '@/lib/collections.mjs'
import { isHttpUrl } from '@/lib/projects.mjs'

export const metadata = { title: 'Shop — ASSUML' }
export const dynamic = 'force-dynamic'

// Solo vetrina: nessun checkout, nessuna chiamata a Stripe. Si ordina dal link dell'articolo o per email.
const CONTACT = 'studenti@conservatorio.ch'
const cta = 'inline-flex min-h-11 items-center px-4 text-sm font-semibold bg-neutral-900 dark:bg-white text-white dark:text-neutral-900 hover:opacity-75 transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FF4D4D] focus-visible:outline-offset-2'

async function getItems() {
  try {
    return await prisma.shopItem.findMany({ where: { active: true, published: true }, orderBy: [{ order: 'asc' }, { createdAt: 'asc' }] })
  } catch { return [] }
}

export default async function ShopPage() {
  const [items, lang] = await Promise.all([getItems(), getLang()])
  const t = tFor(lang)

  return (
    <div className="max-w-6xl mx-auto px-6">

      <section className="py-20 border-b border-neutral-200 dark:border-neutral-800">
        <h1>{t('shop.title')}</h1>
        <p className="mt-6 text-base max-w-xl">{t('shop.intro')}</p>
      </section>

      <section className="py-16">
        {items.length === 0 ? (
          <p className="py-16 text-center font-mono text-sm">{t('shop.empty')}</p>
        ) : (
          <ul className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {items.map(it => {
              const name = pickLang(it, 'name', lang)
              const desc = pickLang(it, 'description', lang)
              const cover = imageUrl(it.images?.[0])
              const external = !!it.orderUrl && isHttpUrl(it.orderUrl)
              const href = external ? it.orderUrl : `mailto:${CONTACT}?subject=${encodeURIComponent(t('shop.mailSubject', { name }))}`
              return (
                <li key={it.id} className="border-2 border-neutral-900 dark:border-white p-6 flex flex-col gap-4">
                  {cover ? (
                    <img src={cover} alt={name} loading="lazy" className="w-full aspect-square object-cover bg-neutral-100 dark:bg-neutral-800" />
                  ) : (
                    <div aria-hidden="true" className="aspect-square bg-neutral-100 dark:bg-neutral-800 flex items-center justify-center">
                      <span className="font-black text-4xl" style={{ background: 'linear-gradient(90deg,#FF4D4D,#00CFCF,#AAFF00)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent', backgroundClip: 'text' }}>A</span>
                    </div>
                  )}
                  <div className="space-y-1.5">
                    <h2 className="font-semibold text-base">{name}</h2>
                    {desc && <p className="text-sm whitespace-pre-line">{desc}</p>}
                  </div>
                  <div className="flex items-center justify-between gap-3 mt-auto">
                    <span className="font-display font-bold">{formatChf(it.priceCents)}</span>
                    {it.soldOut ? (
                      <span className="text-xs font-mono uppercase tracking-widest">{t('shop.soldOut')}</span>
                    ) : (
                      <a href={href} className={cta} {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>
                        {t('shop.order')}<span className="sr-only"> {name}{external ? ` ${t('shop.newTab')}` : ''}</span>
                      </a>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </section>

      <section className="band-tone2 py-14 md:py-20">
        <div className="max-w-4xl">
          <p className="text-sm">
            {t('shop.howTo')} <a href={`mailto:${CONTACT}`} className="underline hover:opacity-75 transition">{CONTACT}</a> {t('shop.howTo2')}
          </p>
        </div>
      </section>
    </div>
  )
}
