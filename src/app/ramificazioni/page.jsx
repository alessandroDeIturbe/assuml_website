'use client'
import { useState, useEffect } from 'react'
import Link           from 'next/link'
import { useSession } from 'next-auth/react'
import { useLang }    from '@/contexts/LanguageContext'
import BrandedImage   from '@/components/BrandedImage'

const ADMIN_EMAIL = 'studenti@conservatorio.ch'

export default function RamificazioniPage() {
  const { data: session } = useSession()
  const { t }             = useLang()
  const [dbContent, setDbContent] = useState({})
  const isAdmin = session?.user?.email === ADMIN_EMAIL || session?.user?.isAdmin

  useEffect(() => {
    fetch('/api/admin/projects/ramificazioni').then(r => r.ok ? r.json() : {}).then(setDbContent).catch(() => {})
  }, [])

  // Merge: DB sovrascrive i18n se presente
  const g = (key) => dbContent[key] || t(`ramificazioni.${key}`)
  const events          = Array.isArray(dbContent.events)          ? dbContent.events          : t('ramificazioni.events')
  const festivalPartners = Array.isArray(dbContent.festivalPartners) ? dbContent.festivalPartners : t('ramificazioni.festivalPartners')

  return (
    <div className="min-h-screen bg-white dark:bg-[#121212] text-neutral-900 dark:text-white">

      {/* ── HERO (Header) ────────────────────────────────────────────── */}
      <section className="max-w-6xl mx-auto px-6 relative">

        <div className="w-full">
          {isAdmin && (
            <Link href="/admin/projects/ramificazioni"
              className="absolute top-6 right-6 flex items-center gap-1.5 px-3 py-1.5 text-xs font-mono
                border border-neutral-900/20 dark:border-white/20
                text-neutral-900/75 dark:text-white/65
                hover:text-neutral-900 dark:hover:text-white
                hover:border-neutral-900/50 dark:hover:border-white/50
                transition">
              <svg viewBox="0 0 24 24" className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7"/>
                <path d="M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z"/>
              </svg>
              {t('common.edit')}
            </Link>
          )}

          {/* Logo — nessun filtro, colori nativi */}
          <BrandedImage
            src="/imgs/logos/ramificazioni logo PNG.PNG"
            alt="Festival Ramificazioni"
            className="w-full max-w-[14rem] h-auto object-contain mb-8"
          />

          <h1>
            {t('ramificazioni.title1')}<br />{t('ramificazioni.title2')}
          </h1>

          <p className="text-base max-w-xl leading-relaxed mb-10 text-neutral-900/75 dark:text-white/75">
            {g('heroPara1')}
          </p>

          <a href="mailto:studenti@conservatorio.ch"
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold hover:opacity-80 transition bg-neutral-900 dark:bg-white text-white dark:text-neutral-900">
            {t('ramificazioni.contactBtn')}
          </a>
        </div>
      </section>

      {/* ── MANIFESTO ────────────────────────────────────────────────── */}
      <section className="py-16 border-b border-neutral-900/10 dark:border-white/[0.08]">
        <div className="max-w-6xl mx-auto px-6 grid md:grid-cols-[1fr_2fr] gap-16">
          <div>
            <p className="text-xs font-mono mb-4 text-neutral-900/75 dark:text-white/75">
              {t('ramificazioni.manifestoLabel')}
            </p>
            <h2>
              {g('manifestoTitle')}
            </h2>
          </div>
          <div className="space-y-4 text-base leading-relaxed text-neutral-900/75 dark:text-white/75">
            <p>{g('manifesto1')}</p>
            <p>{g('manifesto2')}</p>
          </div>
        </div>
      </section>

      {/* ── PROGRAMMA ────────────────────────────────────────────────── */}
      <section className="py-20">
        <div className="max-w-6xl mx-auto px-6">
          <p className="text-xs font-mono mb-12 text-neutral-900/75 dark:text-white/75">
            {t('ramificazioni.programLabel')}
          </p>
          <div className="space-y-6">
            {Array.isArray(events) && events.map(({ titolo, desc, luogo }) => (
              <div key={titolo} className="p-6 space-y-2 border border-neutral-900/10 dark:border-white/[0.08]">
                <h3 className="font-bold text-lg text-neutral-900 dark:text-white">{titolo}</h3>
                <p className="text-sm leading-relaxed text-neutral-900/75 dark:text-white/75">{desc}</p>
                <p className="text-xs font-mono text-neutral-900/70 dark:text-white/65">◦ {luogo}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── FESTIVAL PARTNER ─────────────────────────────────────────── */}
      <section className="py-16 border-t border-neutral-900/10 dark:border-white/[0.08]">
        <div className="max-w-6xl mx-auto px-6">
          <p className="text-xs font-mono mb-8 text-neutral-900/75 dark:text-white/75">
            {t('ramificazioni.partnersLabel')}
          </p>
          <div className="grid sm:grid-cols-3 gap-4">
            {Array.isArray(festivalPartners) && festivalPartners.map(p => (
              <div key={p} className="px-6 py-6 border border-neutral-900/10 dark:border-white/[0.08]">
                <span className="inline-block w-1.5 h-1.5 rounded-full mb-3 bg-neutral-900 dark:bg-white" />
                <p className="font-semibold text-neutral-900 dark:text-white">{p}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

    </div>
  )
}
