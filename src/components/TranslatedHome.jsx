'use client'
import Link from 'next/link'
import { useLang } from '@/contexts/LanguageContext'
import { SPECTRUM } from '@/lib/spectrum'

// Il muro dello spettro: le nove pagine come nove strisce, nei nove toni del logo, nell'ordine della navbar
const WALL = [
  { tone: 0, href: '/associazione',  title: 'nav.chiSiamo',       desc: 'home.associazioneDesc',  cta: 'home.associazioneCta' },
  { tone: 1, href: '/eventi',        title: 'home.eventiTitle',   desc: 'home.eventiDesc',        cta: 'home.eventiCta' },
  { tone: 2, href: '/cisiamo',       title: 'home.podcastTitle',  desc: 'home.podcastDesc',       cta: 'home.podcastCta' },
  { tone: 3, href: '/ramificazioni', title: 'nav.ramificazioni',  desc: 'home.ramificazioniDesc', cta: 'home.ramificazioniCta' },
  { tone: 4, href: '/shop',          title: 'nav.shop',           desc: 'home.shopDesc',          cta: 'home.shopCta' },
  { tone: 5, href: '/appunti',       title: 'home.appuntiTitle',  desc: 'home.appuntiDesc',       cta: 'home.appuntiCta', count: true },
  { tone: 6, href: '/convenzioni',   title: 'nav.convenzioni',    desc: 'home.convenzioniDesc',   cta: 'home.convenzioniCta' },
  { tone: 7, href: '/guida',         title: 'nav.guida',          desc: 'home.guidaDesc',         cta: 'home.guidaCta' },
  { tone: 8, href: '/sostienici',    title: 'nav.sostienici',     desc: 'home.sostieniDesc',      cta: 'home.sostienicCta' },
]

export default function TranslatedHome({ noteCount = null }) {
  const { t } = useLang()
  const words = t('home.hero').split(' ')
  const cut = Math.ceil(words.length / 2)
  const lines = [words.slice(0, cut).join(' '), words.slice(cut).join(' ')]
  return (
    <>
      {/* ── Titolo: condensato nero, riga sfalsata come nei poster ──── */}
      <section className="max-w-6xl mx-auto px-6 pt-10 pb-12 md:pt-16 md:pb-16">
        <h1 data-plain
          className="font-display uppercase font-black leading-[0.86] tracking-[-0.02em] text-neutral-900 dark:text-white text-[clamp(3.25rem,13vw,9.5rem)] [font-variation-settings:'wdth'_62]">
          {lines.map((l, i) => (
            <span key={i} className="block" style={{ marginLeft: i ? '0.7em' : 0 }}>{l}</span>
          ))}
        </h1>
        <div className="mt-8 md:mt-12 grid md:grid-cols-12 gap-6 items-end">
          <p className="md:col-span-4 text-base text-neutral-800 dark:text-neutral-200 max-w-xs">{t('home.tagline')}</p>
          <div className="md:col-span-8 flex flex-wrap gap-3 md:justify-end">
            <Link href="/appunti"
              className="inline-flex items-center min-h-12 px-6 bg-neutral-900 dark:bg-white text-white dark:text-neutral-900 text-sm font-semibold transition-colors duration-150 hover:bg-neutral-700 dark:hover:bg-neutral-200">
              {t('home.ctaAppunti')}
            </Link>
            <Link href="/sostienici"
              className="inline-flex items-center min-h-12 px-6 border-2 border-neutral-900 dark:border-white text-neutral-900 dark:text-white text-sm font-semibold transition-colors duration-150 hover:bg-neutral-900 hover:text-white dark:hover:bg-white dark:hover:text-neutral-900">
              {t('nav.sostienici')}
            </Link>
          </div>
        </div>
      </section>

      {/* ── Muro dello spettro: nove strisce, una per pagina ────────── */}
      <section aria-label="ASSUML"
        className="flex flex-col md:flex-row md:h-[78vh] md:min-h-[34rem] border-y-2 border-neutral-900 dark:border-white">
        {WALL.map(({ tone, href, title, desc, cta, count }) => (
          <Link key={href} href={href} style={{ background: SPECTRUM[tone] }}
            className="mm-grain group relative flex flex-col justify-end gap-2 p-5 min-h-[8.5rem] md:min-h-0 md:flex-1 md:hover:flex-[3.4] md:focus-visible:flex-[3.4] md:transition-[flex] md:duration-300 motion-reduce:transition-none text-neutral-900 border-b-2 md:border-b-0 md:border-r-2 border-neutral-900 last:border-0 focus-visible:outline-neutral-900 focus-visible:outline-offset-[-6px]">
            <h2 className="font-display uppercase font-black leading-none text-4xl md:text-[2.6rem] md:absolute md:left-4 md:top-5 md:[writing-mode:vertical-rl] md:rotate-180 [font-variation-settings:'wdth'_62]">
              {t(title)}
            </h2>
            <div className="md:absolute md:bottom-5 md:left-16 md:w-60 md:opacity-0 md:group-hover:opacity-100 md:group-focus-visible:opacity-100 md:transition-opacity md:duration-300 motion-reduce:transition-none">
              <p className="text-sm max-w-xs">{t(desc)}</p>
              {count && noteCount > 0 && <p className="mt-1 text-sm font-semibold tabular-nums">{noteCount} {t('home.noteCount')}</p>}
              <span className="mt-2 inline-block text-sm font-semibold underline underline-offset-4 decoration-2">{t(cta)}</span>
            </div>
          </Link>
        ))}
      </section>

      {/* ── Chiusura: donazione su nero, due cerchi che si sovrappongono ─ */}
      <section className="relative isolate overflow-hidden bg-neutral-900 text-white">
        <span aria-hidden="true" className="hidden md:block absolute -right-24 -top-32 w-80 h-80 rounded-full"
          style={{ background: SPECTRUM[8], mixBlendMode: 'screen' }} />
        <span aria-hidden="true" className="hidden md:block absolute -right-52 -top-12 w-80 h-80 rounded-full"
          style={{ background: SPECTRUM[6], mixBlendMode: 'screen' }} />
        <div className="relative max-w-6xl mx-auto px-6 py-16 md:py-28 grid md:grid-cols-12 gap-x-6 gap-y-8 items-end">
          <h2 className="md:col-span-8 font-display uppercase font-black leading-[0.86] tracking-[-0.02em] text-[clamp(3rem,12vw,8rem)] [font-variation-settings:'wdth'_62]">
            {t('home.sostieniTitle')}
          </h2>
          <div className="md:col-span-4 space-y-5">
            <p className="text-lg max-w-sm">{t('home.sostieniDesc')}</p>
            <Link href="/sostienici"
              className="inline-flex items-center min-h-12 px-6 bg-[#AAFF00] text-neutral-900 text-sm font-semibold transition-colors duration-150 hover:bg-white">
              {t('home.sostienicCta')}
            </Link>
          </div>
        </div>
      </section>
    </>
  )
}
