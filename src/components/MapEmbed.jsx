'use client'
import { useEffect, useRef, useState } from 'react'
import { mapsUrl, mapsEmbedUrl } from '@/lib/collections.mjs'

const focus = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FF4D4D] focus-visible:outline-offset-2'

// Piccola mappa di Google per l'indirizzo di un evento. Prima del clic nessuna richiesta a Google (informativa privacy, §5):
// al suo posto un riquadro con il pulsante e l'avviso. Il link «Apri in Google Maps» c'è sempre (anche se la CSP blocca l'iframe).
export default function MapEmbed({ address, title, showLabel, notice, openLabel, newTabSr }) {
  const [on, setOn] = useState(false)
  const frame = useRef(null)
  // il pulsante sparisce al clic: il focus passa alla mappa invece di perdersi
  useEffect(() => { if (on) frame.current?.focus() }, [on])
  const src = mapsEmbedUrl(address)
  if (!src) return null
  return (
    <div className="space-y-3">
      <div className="relative w-full aspect-[4/3] sm:aspect-[16/9] border-2 border-[#0A0A0A] dark:border-white bg-[#F5F5F5] dark:bg-[#1A1A1A]">
        {on ? (
          <iframe ref={frame} src={src} title={title} loading="lazy" allowFullScreen
            sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox"
            className={`absolute inset-0 w-full h-full ${focus}`} />
        ) : (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center">
            <button type="button" onClick={() => setOn(true)} className={`min-h-11 px-4 bg-[#0A0A0A] text-white dark:bg-white dark:text-[#0A0A0A] text-sm font-semibold ${focus}`}>{showLabel}</button>
            <p className="max-w-sm text-[13px] leading-snug">{notice}</p>
          </div>
        )}
      </div>
      <p>
        <a href={mapsUrl(address)} target="_blank" rel="noopener noreferrer" className={`inline-flex min-h-11 items-center gap-2 text-sm underline underline-offset-4 hover:opacity-75 ${focus}`}>
          <span>{openLabel}</span><span aria-hidden="true">↗</span><span className="sr-only"> {newTabSr}</span>
        </a>
      </p>
    </div>
  )
}
