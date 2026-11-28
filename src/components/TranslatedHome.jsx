'use client'
import Link from 'next/link'
import { useLang } from '@/contexts/LanguageContext'

// Tre campi di colore pieno = i tre colori del logo. Il colore è un campo, mai il colore del testo.
const PANELS = [
  { key: 'appunti', title: 'home.appuntiTitle', desc: 'home.appuntiDesc', cta: 'home.appuntiCta', href: '/appunti', color: '#FF4D4D' },
  { key: 'podcast', title: 'home.podcastTitle', desc: 'home.podcastDesc', cta: 'home.podcastCta', href: '/cisiamo',  color: '#00CFCF' },
  { key: 'eventi',  title: 'home.eventiTitle',  desc: 'home.eventiDesc',  cta: 'home.eventiCta',  href: '/eventi',   color: '#AAFF00' },
]

export default function TranslatedHome({ noteCount = null }) {
  const { t } = useLang()
  return (
    <>
      {/* ── Hero: titolo su griglia, azioni a filo ──────────────────── */}
      <section className="border-b-2 border-neutral-900 dark:border-white">
        <div className="max-w-6xl mx-auto px-6 pt-12 pb-10 md:pt-20 md:pb-14 grid md:grid-cols-12 gap-x-6 gap-y-8">
          <h1 className="md:col-span-9 text-[clamp(2.75rem,9vw,6rem)] text-neutral-900 dark:text-white break-words">
            {t('home.hero')}
          </h1>
          <div className="md:col-span-3 md:col-start-10 md:self-end space-y-6">
            <p className="text-base text-neutral-700 dark:text-neutral-300 max-w-xs">{t('home.tagline')}</p>
            <div className="flex flex-wrap gap-3">
              <Link href="/appunti"
                className="inline-flex items-center min-h-11 px-5 bg-neutral-900 dark:bg-white text-white dark:text-neutral-900 text-sm font-semibold transition-colors duration-150 hover:bg-neutral-700 dark:hover:bg-neutral-200">
                {t('home.ctaAppunti')}
              </Link>
              <Link href="/sostienici"
                className="inline-flex items-center min-h-11 px-5 border-2 border-neutral-900 dark:border-white text-neutral-900 dark:text-white text-sm font-semibold transition-colors duration-150 hover:bg-neutral-900 hover:text-white dark:hover:bg-white dark:hover:text-neutral-900">
                {t('nav.sostienici')}
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* ── Tre porte: campi di colore a tutta larghezza ────────────── */}
      <section aria-label="ASSUML" className="grid md:grid-cols-3 border-b-2 border-neutral-900 dark:border-white">
        {PANELS.map(({ key, title, desc, cta, href, color }, i) => (
          <Link key={key} href={href} style={{ '--c': color }}
            className={`group flex flex-col justify-between gap-16 min-h-[18rem] md:min-h-[26rem] p-6 md:p-8 bg-[var(--c)] text-neutral-900 transition-colors duration-150 hover:bg-neutral-900 hover:text-[var(--c)] focus-visible:outline-neutral-900 focus-visible:outline-offset-[-8px] ${i < PANELS.length - 1 ? 'border-b-2 md:border-b-0 md:border-r-2 border-neutral-900 dark:border-white' : ''}`}>
            <div className="space-y-4">
              <h2 className="text-4xl md:text-5xl whitespace-pre-line">{t(title).replace(' & ', '\n& ')}</h2>
              <p className="text-base max-w-xs">{t(desc)}</p>
              {key === 'appunti' && noteCount > 0 && (
                <p className="text-sm font-semibold tabular-nums">{noteCount} {t('home.noteCount')}</p>
              )}
            </div>
            <span className="text-sm font-semibold underline underline-offset-4 decoration-2">{t(cta)}</span>
          </Link>
        ))}
      </section>

      {/* ── Chiusura: donazione a campo pieno ───────────────────────── */}
      <section className="bg-[#AAFF00] text-neutral-900">
        <div className="max-w-6xl mx-auto px-6 py-16 md:py-24 grid md:grid-cols-12 gap-x-6 gap-y-8 items-end">
          <h2 className="md:col-span-7 text-[clamp(2.5rem,8vw,6rem)]">{t('home.sostieniTitle')}</h2>
          <div className="md:col-span-4 md:col-start-9 space-y-6">
            <p className="text-lg max-w-sm">{t('home.sostieniDesc')}</p>
            <Link href="/sostienici"
              className="inline-flex items-center min-h-12 px-6 bg-neutral-900 text-white text-sm font-semibold transition-colors duration-150 hover:bg-neutral-700 focus-visible:outline-neutral-900">
              {t('home.sostienicCta')}
            </Link>
          </div>
        </div>
      </section>
    </>
  )
}
