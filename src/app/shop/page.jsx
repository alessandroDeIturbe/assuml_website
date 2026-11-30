import { prisma } from '@/lib/prisma'
import { getLang } from '@/lib/lang'
import { tFor } from '@/lib/dict'
import { pickLang } from '@/lib/i18n.mjs'
import { imageUrl } from '@/lib/collections.mjs'
import { isBuyable } from '@/lib/shop.mjs'
import ShopCatalog from '@/components/shop/ShopCatalog'

export const metadata = { title: 'Shop — ASSUML' }
export const dynamic = 'force-dynamic'

const CONTACT = 'studenti@conservatorio.ch'

async function getItems() {
  try {
    return await prisma.shopItem.findMany({ where: { active: true, published: true }, orderBy: [{ order: 'asc' }, { createdAt: 'asc' }] })
  } catch { return [] }
}

export default async function ShopPage() {
  const [rows, lang] = await Promise.all([getItems(), getLang()])
  const t = tFor(lang)
  // al browser solo ciò che serve a mostrare e scegliere: il prezzo mostrato è informativo, la cassa lo ricalcola sul server
  const items = rows.map(it => ({
    id: it.id, name: pickLang(it, 'name', lang), desc: pickLang(it, 'description', lang) ?? '', priceCents: it.priceCents,
    cover: imageUrl(it.images?.[0]), variants: it.variants ?? [], available: isBuyable(it), left: it.stock != null && it.stock <= 5 ? it.stock : null,
  }))

  return (
    <div className="max-w-6xl mx-auto px-6">
      <section className="py-20">
        <h1>{t('shop.title')}</h1>
        <p className="mt-6 text-base max-w-xl">{t('shop.intro')}</p>
      </section>

      <section className="py-16" aria-label={t('shop.title')}>
        {items.length === 0 ? <p className="py-16 text-center text-sm">{t('shop.empty')}</p> : <ShopCatalog items={items} />}
      </section>

      <section className="band-tone2 py-14 md:py-20">
        <div className="max-w-3xl space-y-3 text-sm">
          <p>{t('shop.howTo')}</p>
          <p>{t('shop.pickupOnly')} {t('shop.contact')} <a href={`mailto:${CONTACT}`} className="underline hover:opacity-75 transition">{CONTACT}</a></p>
        </div>
      </section>
    </div>
  )
}
