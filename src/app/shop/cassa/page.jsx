import Link from 'next/link'
import { auth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { getLang } from '@/lib/lang'
import { tFor } from '@/lib/dict'
import { pickLang } from '@/lib/i18n.mjs'
import { isBuyable, normalizeShopSettings, methodsFor, SHOP_SLUG } from '@/lib/shop.mjs'
import Checkout from '@/components/shop/Checkout'

export const metadata = { title: 'Cassa — Shop ASSUML' }
export const dynamic = 'force-dynamic'

const focus = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FF4D4D] focus-visible:outline-offset-2'

// Cassa: login richiesto (solo account del Conservatorio o di ASSUML). Senza login si vede come accedere e si torna qui.
export default async function CassaPage() {
  const [session, lang] = await Promise.all([auth(), getLang()])
  const t = tFor(lang)
  const [rows, row] = await Promise.all([
    prisma.shopItem.findMany({ where: { active: true, published: true } }).catch(() => []),
    prisma.project.findUnique({ where: { slug: SHOP_SLUG }, select: { content: true } }).catch(() => null),
  ])
  const settings = normalizeShopSettings(row?.content).value
  const items = rows.filter(isBuyable).map(it => ({ id: it.id, name: pickLang(it, 'name', lang), priceCents: it.priceCents, variants: it.variants ?? [] }))

  return (
    <div className="max-w-6xl mx-auto px-6">
      <section className="py-20">
        <Link href="/shop" className={`inline-flex min-h-11 items-center text-sm font-semibold underline underline-offset-4 ${focus}`}>{t('shop.back')}</Link>
        <h1>{t('shop.checkoutTitle')}</h1>
      </section>
      <section className="py-16">
        {session?.user ? (
          <Checkout items={items} methods={methodsFor(settings)} pickup={pickLang(settings, 'pickup', lang) || t('shop.pickupDefault')} />
        ) : (
          <div className="max-w-xl space-y-4">
            <p className="text-lg">{t('shop.loginNeeded')}</p>
            <Link href={`/accedi?callbackUrl=${encodeURIComponent('/shop/cassa')}`} className={`inline-flex min-h-11 items-center px-5 bg-neutral-900 text-white dark:bg-white dark:text-neutral-900 text-sm font-semibold ${focus}`}>{t('shop.login')} →</Link>
          </div>
        )}
      </section>
    </div>
  )
}
