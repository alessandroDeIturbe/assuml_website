'use client'
import { useState, useEffect } from 'react'
import { useLang } from '@/contexts/LanguageContext'
import { dateLocale } from '@/lib/i18n.mjs'
import { pickLang } from '@/lib/i18n.mjs'

const POLL_MS = 60000

export default function Bacheca({ initial = null }) {
  const { t, lang } = useLang()
  const [announcement, setAnnouncement] = useState(initial)

  useEffect(() => {
    async function poll() {
      if (document.hidden) return
      try {
        const res  = await fetch('/api/announcements')
        const data = await res.json()
        const next = Array.isArray(data) && data.length > 0 ? data[0] : null
        // stesso avviso = stesso stato, niente re-render ogni giro
        setAnnouncement(prev =>
          prev?.title === next?.title && prev?.body === next?.body && prev?.title_en === next?.title_en && prev?.body_en === next?.body_en && prev?.createdAt === next?.createdAt ? prev : next)
      } catch {}
    }
    // Il primo valore arriva dal server (initial): si aggiorna solo a intervalli
    const id = setInterval(poll, POLL_MS)
    return () => clearInterval(id)
  }, [])

  if (!announcement) return null

  return (
    <aside role="status" aria-label={t('bacheca.aria')}
      className="band-tone mt-6 py-6 flex flex-wrap items-start justify-between gap-x-6 gap-y-2 motion-safe:animate-fade-in">
      <div className="min-w-0 flex-1 basis-64">
        <p className="text-xs font-mono uppercase tracking-widest mb-1">{t('bacheca.label')}</p>
        <h2 className="text-2xl leading-tight">{pickLang(announcement, 'title', lang)}</h2>
        <p className="text-base max-w-prose mt-2 line-clamp-3">{pickLang(announcement, 'body', lang)}</p>
      </div>
      <time dateTime={new Date(announcement.createdAt).toISOString()}
        className="text-xs font-mono tabular-nums text-[#0A0A0A] shrink-0">
        {new Date(announcement.createdAt).toLocaleDateString(dateLocale(lang))}
      </time>
    </aside>
  )
}
