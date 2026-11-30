'use client'
import { useState, useRef } from 'react'
import { useLang } from '@/contexts/LanguageContext'

const focus = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FF4D4D] focus-visible:outline-offset-2'

// support: { tiers: [{ name, amount, desc }], howTo, email } già nella lingua della pagina (src/lib/sostienici.mjs, supportView)
export default function SostieniciClient({ support }) {
  const { t } = useLang()
  const [amount, setAmount]   = useState('')
  const [custom, setCustom]   = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError]     = useState(null)
  const [tier, setTier]       = useState(null)
  const dialog = useRef(null)

  // pop-up nativo: focus dentro, Esc per chiudere, focus restituito al pulsante della quota
  function openTier(x) { setTier(x); dialog.current?.showModal() }
  function closeTier() { dialog.current?.close() }

  const PRESETS = [10, 25, 50, 100]

  async function handleDonate(e) {
    e.preventDefault()
    const val = parseFloat(amount)
    if (!val || val < 1) { setError(t('sostienici.errMin')); return }
    setError(null)
    setLoading(true)
    try {
      const res  = await fetch('/api/donate/checkout', {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({ amount: val }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? t('sostienici.errServer'))
      window.location.href = data.url
    } catch (e) {
      setError(e.message)
      setLoading(false)
    }
  }

  return (
    <div className="max-w-6xl mx-auto px-6">

      {/* Header */}
      <section>
        <h1>
          {t('sostienici.title')}
        </h1>
        <p className="mt-6 max-w-xl">
          {t('sostienici.intro')}
        </p>
      </section>

      {/* Form donazione */}
      <section className="band-tone2 py-14 md:py-20 grid lg:grid-cols-2 gap-12 lg:gap-24">
        <div>
          <h2 className="font-bold text-3xl tracking-tight text-neutral-900 dark:text-white mb-2">{t('sostienici.donoLibera')}</h2>
          <p className="text-neutral-600 dark:text-neutral-400 text-sm mb-8">{t('sostienici.donoDesc')}</p>

          <form onSubmit={handleDonate} className="space-y-6">
            {/* Preset */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {PRESETS.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => { setAmount(String(p)); setCustom(false) }}
                  className={`py-3 text-sm font-mono font-bold border transition ${
                    amount === String(p) && !custom
                      ? 'bg-neutral-900 text-white border-neutral-900 dark:bg-white dark:text-neutral-900 dark:border-white'
                      : 'border-neutral-300 hover:border-neutral-900 dark:border-neutral-700 dark:hover:border-white'
                  }`}
                >
                  {p} CHF
                </button>
              ))}
            </div>

            {/* Custom amount */}
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => { setCustom(true); setAmount('') }}
                className={`text-xs font-mono underline underline-offset-4 transition ${custom ? 'text-neutral-900 dark:text-white' : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white'}`}
              >
                {t('sostienici.custom')}
              </button>
              {custom && (
                <input
                  type="number"
                  min="1"
                  step="0.5"
                  placeholder="CHF"
                  value={amount}
                  onChange={e => setAmount(e.target.value)}
                  className="bg-transparent text-neutral-900 dark:text-white border-b border-neutral-900 dark:border-white text-sm font-mono py-1 px-2 w-28"
                  autoFocus
                />
              )}
            </div>

            {error && <p role="alert" className="text-ink-red dark:text-brand-red text-sm font-mono">{error}</p>}

            <button
              type="submit"
              disabled={!amount || loading}
              className="w-full py-4 bg-neutral-900 text-white dark:bg-white dark:text-neutral-900 font-semibold text-sm hover:bg-neutral-700 dark:hover:bg-neutral-200 transition-colors duration-150 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {loading ? t('sostienici.redirecting') : `${t('sostienici.donate')} ${amount ? `${amount} CHF` : ''} →`}
            </button>
            <p className="text-xs text-neutral-600 dark:text-neutral-400 font-mono">{t('sostienici.secure')}</p>
          </form>
        </div>

        {/* Quote sostenitore: ogni quota apre il pop-up con le istruzioni scritte dalla dashboard */}
        <div>
          <div className="space-y-6">
            <h2 className="font-bold text-3xl tracking-tight text-neutral-900 dark:text-white">{t('sostienici.quoteTitle')}</h2>
            <p className="text-neutral-600 dark:text-neutral-400 text-sm">{t('sostienici.quoteDesc')}</p>
            <p className="text-sm font-semibold">{t('sostienici.tierHint')}</p>
            <ul className="border-t-2 border-[#0A0A0A]">
              {support.tiers.map((x, i) => (
                <li key={i} className="border-b-2 border-[#0A0A0A]">
                  <button type="button" aria-haspopup="dialog" onClick={() => openTier(x)}
                    className="w-full min-h-11 py-5 px-1 flex items-center justify-between gap-4 text-left hover:bg-[#0A0A0A]/10 transition-colors duration-150 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#0A0A0A] focus-visible:outline-offset-2">
                    <span className="min-w-0">
                      <span className="block font-semibold text-base">{x.name}</span>
                      {x.desc && <span className="block text-sm mt-0.5">{x.desc}</span>}
                    </span>
                    <span className="shrink-0 font-bold text-sm tabular-nums">{x.amount} CHF{t('sostienici.perYear')} <span aria-hidden="true">→</span></span>
                  </button>
                </li>
              ))}
            </ul>
            <p className="text-xs">{t('sostienici.quoteContact1')} <a href={`mailto:${support.email}`} className="underline">{support.email}</a>{t('sostienici.quoteContact2')}</p>
          </div>
        </div>
      </section>

      <dialog ref={dialog} aria-labelledby="tier-title" onClose={() => setTier(null)} onClick={e => { if (e.target === dialog.current) closeTier() }}
        className="w-[min(calc(100%-2rem),36rem)] max-h-[85vh] p-0 border-2 border-[#0A0A0A] dark:border-white bg-white dark:bg-[#121212] text-neutral-900 dark:text-white backdrop:bg-black/60">
        {tier && (
          <div className="p-6 md:p-8 space-y-5">
            <p className="text-sm font-semibold uppercase tracking-wide">{t('sostienici.quoteTitle')}</p>
            <h2 id="tier-title" className="text-3xl">{tier.name}</h2>
            <p className="font-display font-extrabold text-2xl tabular-nums">{t('sostienici.dialogAmount', { amount: tier.amount })}</p>
            {tier.desc && <p>{tier.desc}</p>}
            <div className="border-t-2 border-[#0A0A0A] dark:border-white pt-4">
              <h3 className="mb-2 text-sm font-semibold uppercase tracking-wide">{t('sostienici.dialogHow')}</h3>
              <p className="whitespace-pre-line">{support.howTo}</p>
            </div>
            <div className="flex flex-wrap gap-3">
              <a href={`mailto:${support.email}?subject=${encodeURIComponent(t('sostienici.dialogSubject', { name: tier.name }))}`}
                className={`inline-flex min-h-11 items-center px-5 bg-neutral-900 text-white dark:bg-white dark:text-neutral-900 text-sm font-semibold ${focus}`}>{t('sostienici.dialogCta')}</a>
              <button type="button" onClick={closeTier} className={`inline-flex min-h-11 items-center px-5 border-2 border-neutral-900 dark:border-white text-sm font-semibold ${focus}`}>{t('sostienici.dialogClose')}</button>
            </div>
          </div>
        )}
      </dialog>

    </div>
  )
}
