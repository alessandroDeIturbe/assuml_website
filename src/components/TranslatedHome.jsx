'use client'
import Link from 'next/link'
import { useLang } from '@/contexts/LanguageContext'
import { SPECTRUM } from '@/lib/spectrum'
import StaffBand from '@/components/mixed/StaffBand'
import HandMark from '@/components/mixed/HandMark'

// Sei porte, ognuna nel tono della propria pagina (stessa mappa di lib/spectrum): lette in ordine
// attraversano lo spettro del logo e due campi vicini non sono mai dello stesso colore.
const ROW_1 = [
  { title: 'nav.chiSiamo',      desc: 'home.associazioneDesc',   cta: 'home.associazioneCta',   href: '/associazione',  tone: 0 },
  { title: 'home.eventiTitle',  desc: 'home.eventiDesc',         cta: 'home.eventiCta',         href: '/eventi',        tone: 1 },
  { title: 'home.podcastTitle', desc: 'home.podcastDesc',        cta: 'home.podcastCta',        href: '/cisiamo',       tone: 2 },
]
const ROW_2 = [
  { title: 'nav.ramificazioni', desc: 'home.ramificazioniDesc',  cta: 'home.ramificazioniCta',  href: '/ramificazioni', tone: 3 },
  { title: 'nav.shop',          desc: 'home.shopDesc',           cta: 'home.shopCta',           href: '/shop',          tone: 4 },
  { title: 'home.appuntiTitle', desc: 'home.appuntiDesc',        cta: 'home.appuntiCta',        href: '/appunti',       tone: 5, count: true },
]

function Doors({ items, tall, noteCount, t }) {
  return (
    <section aria-label="ASSUML" className="grid md:grid-cols-3 border-b-2 border-neutral-900 dark:border-white">
      {items.map(({ title, desc, cta, href, tone, count }, i) => (
        <Link key={href} href={href} style={{ background: SPECTRUM[tone] }}
          className={`mm-grain mm-halftone ${i % 2 ? 'mm-halftone-flip' : ''} group flex flex-col justify-between gap-12 p-6 md:p-8 text-neutral-900 transition-shadow duration-150 hover:shadow-[inset_0_-10px_0_#0A0A0A] focus-visible:outline-neutral-900 focus-visible:outline-offset-[-8px] ${tall ? 'min-h-[18rem] md:min-h-[24rem]' : 'min-h-[14rem] md:min-h-[16rem]'} ${i < items.length - 1 ? 'border-b-2 md:border-b-0 md:border-r-2 border-neutral-900 dark:border-white' : ''}`}>
          <div className="space-y-3">
            <h2 className={`${tall ? 'text-4xl md:text-5xl' : 'text-3xl md:text-4xl'} whitespace-pre-line`}>{t(title).replace(' & ', '\n& ')}</h2>
            <p className="text-base max-w-xs">{t(desc)}</p>
            {count && noteCount > 0 && <p className="text-sm font-semibold tabular-nums">{noteCount} {t('home.noteCount')}</p>}
          </div>
          <span className="text-sm font-semibold underline underline-offset-4 decoration-2">{t(cta)}</span>
        </Link>
      ))}
    </section>
  )
}

export default function TranslatedHome({ noteCount = null }) {
  const { t } = useLang()
  return (
    <>
      {/* ── Hero: titolo su griglia, azioni a filo ──────────────────── */}
      <section className="border-b-2 border-neutral-900 dark:border-white">
        <div className="max-w-6xl mx-auto px-6 pt-12 pb-10 md:pt-20 md:pb-14 grid md:grid-cols-12 gap-x-6 gap-y-8">
          <div className="md:col-span-9">
            <h1 data-plain className="text-[clamp(2.75rem,9vw,6rem)] text-neutral-900 dark:text-white break-words">
              {t('home.hero')}
            </h1>
            <HandMark variant="underline" className="mt-1 w-40 md:w-64 h-auto text-neutral-900 dark:text-white" />
          </div>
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
        <div className="max-w-6xl mx-auto px-6 pb-8 text-neutral-900 dark:text-white">
          <StaffBand className="w-full h-auto" />
        </div>
      </section>

      {/* ── Sei porte: due file di campi, spettro in ordine ─────────── */}
      <Doors items={ROW_1} tall t={t} />
      <Doors items={ROW_2} noteCount={noteCount} t={t} />

      {/* ── Chiusura: donazione, ultimo tono dello spettro ──────────── */}
      <section style={{ background: SPECTRUM[8] }} className="text-neutral-900">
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
