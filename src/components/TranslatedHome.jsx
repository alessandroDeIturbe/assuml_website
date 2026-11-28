'use client'
import Link from 'next/link'
import { useLang } from '@/contexts/LanguageContext'

const SECTIONS = [
  { titleKey: 'home.appuntiTitle', descKey: 'home.appuntiDesc', ctaKey: 'home.appuntiCta', href: '/appunti',    accent: '#FF4D4D' },
  { titleKey: 'home.podcastTitle', descKey: 'home.podcastDesc', ctaKey: 'home.podcastCta', href: '/cisiamo',   accent: '#00CFCF' },
  { titleKey: 'home.sostieniTitle',descKey: 'home.sostieniDesc',ctaKey: 'home.sostienicCta',href:'/sostienici', accent: '#AAFF00' },
]

export default function TranslatedHome() {
  const { t } = useLang()
  return (
    <>
      {/* ── Hero ────────────────────────────────────────────────────── */}
      <section className="py-16 md:py-32 border-b border-neutral-200 dark:border-neutral-800">
        <p className="text-xs font-mono uppercase tracking-widest text-neutral-600 dark:text-neutral-400 mb-5 md:mb-8">
          {t('home.tagline')}
        </p>
        <h1 className="font-black text-[clamp(2.5rem,11vw,8rem)] leading-none tracking-tight text-neutral-900 dark:text-white max-w-4xl break-words motion-safe:animate-fade-in">
          {t('home.hero')}{' '}
          <span className="text-brand">ASSUML</span>.
        </h1>
        <div className="mt-8 md:mt-12 flex flex-wrap gap-4">
          <Link href="/appunti"
            className="inline-flex items-center gap-2 px-6 py-3 bg-neutral-900 dark:bg-white text-white dark:text-neutral-900 text-sm font-semibold transition-[transform,background-color] duration-150 hover:bg-neutral-700 dark:hover:bg-neutral-200 motion-safe:active:scale-[0.97] focus-visible:outline-offset-4">
            {t('home.ctaAppunti')} <span aria-hidden="true" className="text-[#AAFF00] dark:text-neutral-900">→</span>
          </Link>
          <Link href="/cisiamo"
            className="inline-flex items-center gap-2 px-6 py-3 border border-neutral-900 dark:border-neutral-200 text-sm font-semibold transition-[transform,background-color] duration-150 hover:bg-neutral-50 dark:hover:bg-neutral-900 motion-safe:active:scale-[0.97] focus-visible:outline-offset-4">
            {t('home.ctaPodcast')}
          </Link>
        </div>
      </section>

      {/* ── Sezioni ─────────────────────────────────────────────────── */}
      {SECTIONS.map(({ titleKey, descKey, ctaKey, href, accent }, i, arr) => (
        <section key={titleKey}
          className={`py-14 md:py-24 grid md:grid-cols-[1fr_2fr] gap-6 md:gap-8 lg:gap-16 items-start ${i < arr.length-1 ? 'border-b border-neutral-200 dark:border-neutral-800' : ''}`}>
          <div>
            {/* barra d'accento: il colore resta fuori dal testo (contrasto) */}
            <span aria-hidden="true" className="block h-1 w-10 mb-4" style={{ background: accent }} />
            <h2 className="font-bold text-3xl md:text-4xl tracking-tight text-neutral-900 dark:text-white leading-tight whitespace-pre-line">
              {t(titleKey).replace(' & ', '\n& ')}
            </h2>
          </div>
          <div className="space-y-6">
            <p className="text-lg text-neutral-600 dark:text-neutral-400 leading-relaxed max-w-prose">{t(descKey)}</p>
            <Link href={href} style={{ '--a': accent }}
              className="inline-flex items-center min-h-11 text-sm font-mono underline underline-offset-4 decoration-2 decoration-neutral-300 dark:decoration-neutral-700 text-neutral-900 dark:text-neutral-100 transition-[text-decoration-color] duration-150 hover:decoration-[var(--a)] focus-visible:decoration-[var(--a)]">
              {t(ctaKey)}
            </Link>
          </div>
        </section>
      ))}
    </>
  )
}
