'use client'
import { useState } from 'react'
import { useLang } from '@/contexts/LanguageContext'

export default function SostienicPage() {
  const { t, lang } = useLang()
  const [amount, setAmount]   = useState('')
  const [custom, setCustom]   = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError]     = useState(null)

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

        {/* Quote sostenitore */}
        <div>
          <div className="space-y-6">
            <h2 className="font-bold text-3xl tracking-tight text-neutral-900 dark:text-white">{t('sostienici.quoteTitle')}</h2>
            <p className="text-neutral-600 dark:text-neutral-400 text-sm">{t('sostienici.quoteDesc')}</p>
            <div className="divide-y divide-neutral-200 dark:divide-neutral-700">
              {[
                { label: 'sostienici.tierBase', amount: 50,  desc: 'sostienici.tierBaseDesc' },
                { label: 'sostienici.tierPlus', amount: 150, desc: 'sostienici.tierPlusDesc' },
                { label: 'sostienici.tierInst', amount: 500, desc: 'sostienici.tierInstDesc' },
              ].map(({ label, amount: a, desc }) => (
                <div key={label} className="py-5 flex items-center justify-between gap-4">
                  <div>
                    <p className="font-semibold text-sm text-neutral-900 dark:text-white">{t(label)}</p>
                    <p className="text-xs text-neutral-600 dark:text-neutral-400 mt-0.5">{t(desc)}</p>
                  </div>
                  <span className="font-mono font-bold text-sm shrink-0 text-neutral-900 dark:text-neutral-100">{a} CHF{t('sostienici.perYear')}</span>
                </div>
              ))}
            </div>
            <p className="text-xs text-neutral-600 dark:text-neutral-400 font-mono">{t('sostienici.quoteContact1')} <a href="mailto:studenti@conservatorio.ch" className="underline">studenti@conservatorio.ch</a>{t('sostienici.quoteContact2')}</p>
          </div>
        </div>
      </section>

    </div>
  )
}
