'use client'
import { useState, useEffect } from 'react'

const POLL_MS = 60000

export default function Bacheca({ initial = null }) {
  const [announcement, setAnnouncement] = useState(initial)

  useEffect(() => {
    async function poll() {
      if (document.hidden) return
      try {
        const res  = await fetch('/api/admin/announcements')
        const data = await res.json()
        const next = Array.isArray(data) && data.length > 0 ? data[0] : null
        // stesso avviso = stesso stato, niente re-render ogni giro
        setAnnouncement(prev =>
          prev?.title === next?.title && prev?.body === next?.body && prev?.createdAt === next?.createdAt ? prev : next)
      } catch {}
    }
    // Il primo valore arriva dal server (initial): si aggiorna solo a intervalli
    const id = setInterval(poll, POLL_MS)
    return () => clearInterval(id)
  }, [])

  if (!announcement) return null

  return (
    <div role="status" aria-label="Avviso ASSUML"
      className="mt-6 px-5 py-4 border-l-2 border-[#FF4D4D] bg-neutral-50 dark:bg-neutral-900 flex items-start justify-between gap-4 motion-safe:animate-fade-in">
      <div>
        <p className="text-xs font-mono uppercase tracking-widest text-ink-red dark:text-brand-red mb-1">Avviso ASSUML</p>
        <p className="text-sm font-semibold text-neutral-900 dark:text-white">{announcement.title}</p>
        <p className="text-sm text-neutral-600 dark:text-neutral-400 mt-0.5 line-clamp-3">{announcement.body}</p>
      </div>
      <time dateTime={new Date(announcement.createdAt).toISOString()}
        className="text-xs font-mono tabular-nums text-neutral-600 dark:text-neutral-400 shrink-0 mt-0.5">
        {new Date(announcement.createdAt).toLocaleDateString('it-IT')}
      </time>
    </div>
  )
}
