import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { auth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { getLang } from '@/lib/lang'
import { tFor } from '@/lib/dict'
import { pickLang, dateLocale } from '@/lib/i18n.mjs'
import { formatChf } from '@/lib/collections.mjs'
import { payReference, normalizeShopSettings, ORDER_ID_RE, SHOP_SLUG } from '@/lib/shop.mjs'
import ReceiptUpload from '@/components/shop/ReceiptUpload'

export const metadata = { title: 'Ordine — Shop ASSUML' }
export const dynamic = 'force-dynamic'

const focus = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FF4D4D] focus-visible:outline-offset-2'

// Pagina di un ordine: solo chi l'ha fatto. Mostra stato, coordinate per pagare (TWINT/IBAN) e invio della ricevuta, istruzioni di ritiro.
export default async function OrderPage({ params, searchParams }) {
  const { id } = await params
  const sp = await searchParams
  if (typeof id !== 'string' || !ORDER_ID_RE.test(id)) notFound()
  const [session, lang] = await Promise.all([auth(), getLang()])
  if (!session?.user?.id) redirect(`/accedi?callbackUrl=${encodeURIComponent(`/shop/ordini/${id}`)}`)
  const order = await prisma.shopOrder.findFirst({ where: { id, userId: session.user.id }, include: { lines: true } })
  if (!order) notFound()
  const t = tFor(lang)
  const row = await prisma.project.findUnique({ where: { slug: SHOP_SLUG }, select: { content: true } }).catch(() => null)
  const s = normalizeShopSettings(row?.content).value
  const ref = payReference(order.id)
  const st = order.status
  const date = order.createdAt.toLocaleDateString(dateLocale(lang), { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Zurich' })

  return (
    <div className="max-w-6xl mx-auto px-6">
      <section className="py-20">
        <Link href="/shop/ordini" className={`inline-flex min-h-11 items-center text-sm font-semibold underline underline-offset-4 ${focus}`}>← {t('shop.myOrders')}</Link>
        <h1>{t('shop.order', { ref })}</h1>
        <p className="mt-6 text-lg font-semibold">{t(`shop.status_${st}`)}</p>
        <p className="mt-2 text-sm">{t('shop.date', { date })}</p>
      </section>

      <section className="py-16 grid md:grid-cols-2 gap-12 items-start">
        <div className="space-y-4">
          <h2 className="text-2xl">{t('shop.lines')}</h2>
          <ul className="border-t-2 border-neutral-900 dark:border-white">
            {order.lines.map(l => (
              <li key={l.id} className="flex justify-between gap-4 py-3 border-b border-neutral-300 dark:border-neutral-700">
                <span className="min-w-0 break-words">{l.qty} × {l.name}{l.variant ? ` · ${l.variant}` : ''}</span>
                <span className="shrink-0 tabular-nums">{formatChf(l.unitCents * l.qty)}</span>
              </li>
            ))}
          </ul>
          <p className="flex justify-between gap-4 text-lg font-semibold"><span>{t('shop.total')}</span><span className="tabular-nums">{formatChf(order.totalCents)}</span></p>
          <h3 className="pt-4 text-sm font-semibold uppercase tracking-wide">{t('shop.pickupTitle')}</h3>
          <p className="text-sm whitespace-pre-line">{pickLang(s, 'pickup', lang) || t('shop.pickupDefault')}</p>
        </div>

        <div className="space-y-4">
          {st === 'PENDING_PAYMENT' && order.method === 'MANUAL' && (
            <>
              {order.note && <p role="alert" className="font-semibold">{t('shop.rejected', { reason: order.note })}</p>}
              <h2 className="text-2xl">{t('shop.payWith')}</h2>
              <dl className="grid grid-cols-[max-content_minmax(0,1fr)] gap-x-4 gap-y-2">
                {s.beneficiary && <><dt className="font-semibold">{t('shop.beneficiary')}</dt><dd className="break-words">{s.beneficiary}</dd></>}
                {s.iban && <><dt className="font-semibold">IBAN</dt><dd className="tabular-nums break-all">{s.iban}</dd></>}
                {s.twint && <><dt className="font-semibold">TWINT</dt><dd className="break-words">{s.twint}</dd></>}
                <dt className="font-semibold">{t('shop.reference')}</dt><dd className="font-semibold">{ref}</dd>
                <dt className="font-semibold">{t('shop.total')}</dt><dd className="tabular-nums">{formatChf(order.totalCents)}</dd>
              </dl>
              <p className="text-sm">{t('shop.referenceHint')}</p>
              {pickLang(s, 'note', lang) && <p className="text-sm whitespace-pre-line">{pickLang(s, 'note', lang)}</p>}
              <ReceiptUpload orderId={order.id} />
            </>
          )}
          {st === 'PENDING_PAYMENT' && order.method === 'STRIPE' && <p className="text-lg">{sp?.pagato ? t('shop.stripePending') : t('shop.stripeOpen')}</p>}
          {st === 'RECEIPT_SUBMITTED' && <p className="text-lg">{t('shop.uploaded')}</p>}
          {st === 'PAID' && <p className="text-lg">{t('shop.paidPickup')}</p>}
          {st === 'PICKED_UP' && <p className="text-lg">{t('shop.status_PICKED_UP')}</p>}
          {st === 'CANCELLED' && <p className="text-lg">{t('shop.cancelled', { reason: order.cancelReason ?? '' })}</p>}
        </div>
      </section>
    </div>
  )
}
