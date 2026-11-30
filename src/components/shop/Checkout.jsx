'use client'
import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useLang } from '@/contexts/LanguageContext'
import { formatChf } from '@/lib/collections.mjs'
import { useCart } from '@/components/shop/cart'

const focus = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FF4D4D] focus-visible:outline-offset-2'

// Cassa: riepilogo del carrello, scelta del pagamento, invio. Il server ricalcola prezzi e disponibilità (POST /api/shop/orders).
// items: articoli acquistabili { id, name, priceCents, variants }; methods: ['STRIPE', 'MANUAL'] attivi; pickup: istruzioni di ritiro
export default function Checkout({ items, methods, pickup }) {
  const { t } = useLang()
  const router = useRouter()
  const [lines, save, ready] = useCart()
  const [method, setMethod] = useState(methods[0] ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const byId = new Map(items.map(i => [i.id, i]))
  // solo righe ancora acquistabili e con una variante valida; il server ricontrolla comunque tutto
  const ok = lines.filter(l => { const it = byId.get(l.itemId); return !!it && (it.variants.length ? it.variants.includes(l.variant) : !l.variant) })
  const total = ok.reduce((s, l) => s + byId.get(l.itemId).priceCents * l.qty, 0)

  async function submit(e) {
    e.preventDefault()
    setError('')
    setBusy(true)
    const res = await fetch('/api/shop/orders', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ cart: ok.map(({ itemId, variant, qty }) => ({ itemId, variant, qty })), method }) }).catch(() => null)
    const data = res ? await res.json().catch(() => ({})) : {}
    if (!res || !res.ok) { setBusy(false); setError(res ? data.error ?? t('shop.errServer') : t('shop.errNetwork')); return }
    save([])
    if (data.url) window.location.href = data.url
    else router.push(data.next)
  }

  if (!ready) return null
  if (ok.length === 0) return (
    <p className="text-lg">{t('shop.cartEmpty')} <Link href="/shop" className={`underline underline-offset-4 ${focus}`}>{t('shop.back')}</Link></p>
  )
  return (
    <form onSubmit={submit} className="grid md:grid-cols-2 gap-10 items-start">
      <div className="space-y-4">
        <h2 className="text-2xl">{t('shop.cart')}</h2>
        <ul className="border-t-2 border-neutral-900 dark:border-white">
          {ok.map(l => {
            const it = byId.get(l.itemId)
            return (
              <li key={`${l.itemId}-${l.variant}`} className="flex justify-between gap-4 py-3 border-b border-neutral-300 dark:border-neutral-700">
                <span className="min-w-0 break-words">{l.qty} × {it.name}{l.variant ? ` · ${l.variant}` : ''}</span>
                <span className="shrink-0 tabular-nums">{formatChf(it.priceCents * l.qty)}</span>
              </li>
            )
          })}
        </ul>
        <p className="flex justify-between gap-4 text-lg font-semibold"><span>{t('shop.total')}</span><span className="tabular-nums">{formatChf(total)}</span></p>
        <div className="space-y-1">
          <h3 className="text-sm font-semibold uppercase tracking-wide">{t('shop.pickup')}</h3>
          <p className="text-sm whitespace-pre-line">{pickup}</p>
        </div>
      </div>
      <div className="space-y-4">
        {methods.length === 0 ? <p>{t('shop.noMethods')}</p> : (
          <fieldset className="space-y-3">
            <legend className="mb-2 font-display font-extrabold uppercase text-2xl">{t('shop.method')}</legend>
            {methods.map(m => (
              <label key={m} className={`flex gap-3 p-4 border-2 cursor-pointer ${method === m ? 'border-neutral-900 dark:border-white' : 'border-neutral-300 dark:border-neutral-700'}`}>
                <input type="radio" name="method" value={m} checked={method === m} onChange={() => setMethod(m)} className="mt-1 w-5 h-5 shrink-0 accent-neutral-900 dark:accent-white" />
                <span>
                  <span className="block font-semibold">{t(m === 'STRIPE' ? 'shop.methodStripe' : 'shop.methodManual')}</span>
                  <span className="block text-sm">{t(m === 'STRIPE' ? 'shop.methodStripeHint' : 'shop.methodManualHint')}</span>
                </span>
              </label>
            ))}
          </fieldset>
        )}
        {error && <p role="alert" className="text-sm font-semibold text-ink-red dark:text-brand-red">{error}</p>}
        <button type="submit" disabled={busy || !method} className={`w-full min-h-12 px-5 bg-neutral-900 text-white dark:bg-white dark:text-neutral-900 font-semibold text-sm hover:opacity-80 disabled:opacity-40 disabled:cursor-not-allowed ${focus}`}>
          {busy ? t('shop.sending') : method === 'STRIPE' ? t('shop.confirmPay', { total: formatChf(total) }) : t('shop.confirm')}
        </button>
      </div>
    </form>
  )
}
