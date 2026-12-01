import Link from 'next/link'
import { redirect } from 'next/navigation'
import { auth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { getLang } from '@/lib/lang'
import { tFor } from '@/lib/dict'
import { dateLocale } from '@/lib/i18n.mjs'
import { formatChf } from '@/lib/collections.mjs'
import { payReference } from '@/lib/shop.mjs'

export const metadata = { title: 'I miei ordini — ASSUML' }
export const dynamic = 'force-dynamic'

const focus = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FF4D4D] focus-visible:outline-offset-2'

export default async function MyOrdersPage() {
  const [session, lang] = await Promise.all([auth(), getLang()])
  if (!session?.user?.id) redirect(`/accedi?callbackUrl=${encodeURIComponent('/shop/ordini')}`)
  const t = tFor(lang)
  const orders = await prisma.shopOrder.findMany({ where: { userId: session.user.id }, orderBy: { createdAt: 'desc' }, take: 50, select: { id: true, status: true, totalCents: true, createdAt: true } })
  return (
    <div className="max-w-6xl mx-auto px-6">
      <section className="py-20">
        <h1>{t('shop.ordersTitle')}</h1>
      </section>
      <section className="py-16">
        {orders.length === 0 ? (
          <p className="text-lg">{t('shop.ordersEmpty')} <Link href="/shop" className={`underline underline-offset-4 ${focus}`}>{t('shop.back')}</Link></p>
        ) : (
          <ul className="border-t-2 border-neutral-900 dark:border-white">
            {orders.map(o => (
              <li key={o.id} className="border-b border-neutral-300 dark:border-neutral-700">
                <Link href={`/shop/ordini/${o.id}`} className={`grid grid-cols-2 md:grid-cols-4 gap-x-6 gap-y-1 py-4 min-h-11 items-center hover:underline underline-offset-4 ${focus}`}>
                  <span className="font-semibold">{t('shop.order', { ref: payReference(o.id) })}</span>
                  <span className="text-sm">{o.createdAt.toLocaleDateString(dateLocale(lang), { timeZone: 'Europe/Zurich' })}</span>
                  <span className="text-sm">{t(`shop.status_${o.status}`)}</span>
                  <span className="tabular-nums md:text-right">{formatChf(o.totalCents)}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
