'use client'
import { useState } from 'react'
import Link from 'next/link'
import { useLang } from '@/contexts/LanguageContext'
import { formatChf } from '@/lib/collections.mjs'
import { MAX_QTY } from '@/lib/shop.mjs'
import { useCart, addLine } from '@/components/shop/cart'

const focus = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FF4D4D] focus-visible:outline-offset-2'
const btnInk = `inline-flex min-h-11 items-center justify-center px-4 text-sm font-semibold bg-neutral-900 text-white dark:bg-white dark:text-neutral-900 hover:opacity-80 disabled:opacity-40 disabled:cursor-not-allowed ${focus}`
const field = `block mt-1 min-h-11 border-2 border-neutral-900 dark:border-white bg-white dark:bg-[#121212] text-neutral-900 dark:text-white px-2 text-sm ${focus}`
const small = `min-h-11 min-w-11 inline-flex items-center justify-center border-2 border-neutral-900 dark:border-white text-lg font-semibold disabled:opacity-40 ${focus}`

// Scheda di un articolo: variante (se ce ne sono), quantità, aggiungi. items arrivano dal server già tradotti.
function Card({ it, onAdd }) {
  const { t } = useLang()
  const [variant, setVariant] = useState('')
  const [qty, setQty] = useState(1)
  const [msg, setMsg] = useState('')
  const max = Math.min(MAX_QTY, it.left ?? MAX_QTY)
  const needVariant = it.variants.length > 0
  function add() {
    if (needVariant && !variant) { setMsg(t('shop.chooseVariant')); return }
    onAdd(it.id, variant, qty)
    setMsg(t('shop.added'))
  }
  return (
    <li className="flex flex-col">
      {it.cover
        ? <img src={it.cover} alt={it.name} loading="lazy" className="w-full aspect-square object-cover bg-neutral-100 dark:bg-neutral-800" />
        : <div aria-hidden="true" className="mm-dots aspect-square flex items-center justify-center" style={{ background: 'var(--tone)' }}><span className="font-display font-black text-7xl text-[#0A0A0A]">A</span></div>}
      <div className="p-5 flex-1 flex flex-col gap-3">
        <h2 className="text-xl break-words">{it.name}</h2>
        {it.desc && <p className="text-sm whitespace-pre-line">{it.desc}</p>}
        <p className="font-display font-extrabold text-2xl tabular-nums">{formatChf(it.priceCents)}</p>
        {it.available && it.left != null && <p className="text-sm font-semibold">{t(it.left === 1 ? 'shop.onlyOne' : 'shop.only', { n: it.left })}</p>}
        {!it.available ? (
          <p className="mt-auto text-sm font-semibold uppercase tracking-wide">{t('shop.soldOut')}</p>
        ) : (
          <div className="mt-auto flex flex-wrap items-end gap-2">
            {needVariant && (
              <label className="text-sm font-semibold">{t('shop.variant')}
                <select value={variant} onChange={e => { setVariant(e.target.value); setMsg('') }} className={field}>
                  <option value="">{t('shop.chooseVariant')}</option>
                  {it.variants.map(v => <option key={v} value={v}>{v}</option>)}
                </select>
              </label>
            )}
            <label className="text-sm font-semibold">{t('shop.qty')}
              <select value={qty} onChange={e => setQty(Number(e.target.value))} className={field}>
                {Array.from({ length: max }, (_, i) => <option key={i + 1} value={i + 1}>{i + 1}</option>)}
              </select>
            </label>
            <button type="button" onClick={add} className={btnInk}>{t('shop.add')}<span className="sr-only"> {it.name}</span></button>
          </div>
        )}
        <p role="status" className="text-sm min-h-5">{msg}</p>
      </div>
    </li>
  )
}

// Catalogo + carrello. Il carrello vive nel browser; la cassa (/shop/cassa) manda solo id, variante e quantità.
export default function ShopCatalog({ items }) {
  const { t } = useLang()
  const [lines, save, ready] = useCart()
  const byId = new Map(items.map(i => [i.id, i]))
  const rows = lines.map(l => ({ ...l, it: byId.get(l.itemId) ?? null }))
  const valid = rows.filter(r => r.it?.available)
  const total = valid.reduce((s, r) => s + r.it.priceCents * r.qty, 0)
  const count = valid.reduce((s, r) => s + r.qty, 0)
  const setQty = (i, q) => save(q > 0 ? lines.map((l, j) => (j === i ? { ...l, qty: q } : l)) : lines.filter((_, j) => j !== i))
  return (
    <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_20rem] gap-10 items-start">
      <ul className="rule-grid sm:grid-cols-2">
        {items.map(it => <Card key={it.id} it={it} onAdd={(id, v, q) => save(addLine(lines, id, v, q, Math.min(MAX_QTY, it.left ?? MAX_QTY)))} />)}
      </ul>
      <aside id="carrello" aria-labelledby="cart-title" className="scroll-mt-20 mt-10 lg:mt-0 lg:sticky lg:top-20 border-2 border-neutral-900 dark:border-white p-5 space-y-4">
        <h2 id="cart-title" className="text-2xl">{t('shop.cart')}</h2>
        {!ready ? null : rows.length === 0 ? <p className="text-sm">{t('shop.cartEmpty')}</p> : (
          <>
            <ul className="divide-y divide-neutral-300 dark:divide-neutral-700">
              {rows.map((r, i) => (
                <li key={`${r.itemId}-${r.variant}`} className="py-3 space-y-2">
                  <p className="text-sm font-semibold break-words">{r.it ? r.it.name : t('shop.unavailable')}{r.variant ? ` · ${r.variant}` : ''}</p>
                  {r.it && !r.it.available && <p className="text-sm">{t('shop.unavailable')}</p>}
                  <div className="flex items-center gap-2">
                    <button type="button" onClick={() => setQty(i, r.qty - 1)} className={small} aria-label={t('shop.less', { name: r.it?.name ?? '' })}>−</button>
                    <span className="w-8 text-center tabular-nums">{r.qty}</span>
                    <button type="button" onClick={() => setQty(i, r.qty + 1)} disabled={r.qty >= Math.min(MAX_QTY, r.it?.left ?? MAX_QTY)} className={small} aria-label={t('shop.more', { name: r.it?.name ?? '' })}>+</button>
                    <button type="button" onClick={() => setQty(i, 0)} className={`ml-auto min-h-11 text-sm underline underline-offset-4 ${focus}`}>{t('shop.remove')}<span className="sr-only"> {r.it?.name ?? ''}</span></button>
                  </div>
                </li>
              ))}
            </ul>
            <p className="flex justify-between gap-4 font-semibold"><span>{t('shop.total')}</span><span className="tabular-nums">{formatChf(total)}</span></p>
            <p className="text-sm">{t('shop.pickupOnly')}</p>
            {count > 0 && <Link href="/shop/cassa" className={`${btnInk} w-full`}>{t('shop.checkout')} →</Link>}
          </>
        )}
      </aside>
      {ready && count > 0 && (
        <>
          <div aria-hidden="true" className="h-20 lg:hidden" />
          <div className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-neutral-900 text-white px-6 py-2 flex items-center justify-between gap-4">
            <a href="#carrello" className={`min-h-11 inline-flex items-center text-sm font-semibold underline underline-offset-4 ${focus}`}>{t('shop.cart')} ({count}) · {formatChf(total)}</a>
            <Link href="/shop/cassa" className={`min-h-11 inline-flex items-center px-4 bg-white text-neutral-900 text-sm font-semibold ${focus}`}>{t('shop.checkout')} →</Link>
          </div>
        </>
      )}
    </div>
  )
}
