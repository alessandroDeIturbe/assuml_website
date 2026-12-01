'use client'
import { useEffect, useRef, useState, useCallback } from 'react'
import 'pdfjs-dist/web/pdf_viewer.css'
import { useLang } from '@/contexts/LanguageContext'
import { dateLocale } from '@/lib/i18n.mjs'

// Viewer protetto degli appunti (V6): pagine, ricerca e link interni dai componenti ufficiali di pdf.js
// (pdfjs-dist/web/pdf_viewer.mjs, già installato), barra dei comandi nostra. Nessuna dipendenza nuova.
// Protezioni invariate: il PDF arriva solo da /api/notes/[id]/stream con il cookie di sessione, niente download
// né stampa, filigrana con email e data su ogni pagina e miniatura, tasto destro, copia e Ctrl+S/P bloccati.
// ponytail: deterrenza, non DRM: chi può leggere il PDF lo ha comunque nel browser (come prima della V6).

const ZOOMS = [0.5, 0.75, 1, 1.25, 1.5, 2, 3]
const PRESETS = ['page-width', 'page-fit']
const ctl = 'min-h-11 min-w-11 px-2 inline-flex items-center justify-center border-2 border-[#0A0A0A] dark:border-white text-base font-semibold disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FF4D4D] focus-visible:outline-offset-2'
const idle = 'bg-white dark:bg-[#121212] text-[#0A0A0A] dark:text-white hover:bg-neutral-100 dark:hover:bg-neutral-800'
const on = 'bg-[#AAFF00] text-[#0A0A0A]'
const field = 'min-h-11 border-2 border-[#0A0A0A] dark:border-white bg-white dark:bg-[#121212] text-[#0A0A0A] dark:text-white px-2 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FF4D4D] focus-visible:outline-offset-2'

const outlineRow = 'block w-full min-h-11 px-3 py-2 text-left text-sm break-words hover:bg-neutral-100 dark:hover:bg-neutral-800 disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FF4D4D] focus-visible:-outline-offset-2'

// Indice del PDF (outline): voci annidate; quelle con un URL aprono una nuova scheda come i link esterni del documento
function Outline({ items, onGo, newTab, depth = 0 }) {
  return (
    <ul className={depth ? 'ml-3 pl-2 border-l-2 border-neutral-300 dark:border-neutral-700' : ''}>
      {items.map((it, i) => (
        <li key={i}>
          {it.url && /^(https?:|mailto:)/i.test(it.url)
            ? <a href={it.url} target="_blank" rel="noopener noreferrer nofollow" className={outlineRow}>{it.title} <span aria-hidden="true">↗</span><span className="sr-only"> {newTab}</span></a>
            : <button type="button" disabled={!it.dest} onClick={() => onGo(it.dest)} className={outlineRow}>{it.title}</button>}
          {it.items?.length > 0 && <Outline items={it.items} onGo={onGo} newTab={newTab} depth={depth + 1} />}
        </li>
      ))}
    </ul>
  )
}

// Miniatura disegnata solo quando entra in vista, con la sua filigrana
function Thumb({ doc, n, active, onGo, wm, label }) {
  const ref = useRef(null)
  useEffect(() => {
    const c = ref.current
    let task = null
    let done = false
    const io = new IntersectionObserver(async ([e]) => {
      if (!e.isIntersecting || done) return
      done = true
      io.disconnect()
      const p = await doc.getPage(n).catch(() => null)
      if (!p || !c.isConnected) return
      const vp = p.getViewport({ scale: 160 / p.getViewport({ scale: 1 }).width })
      c.width = Math.round(vp.width)
      c.height = Math.round(vp.height)
      task = p.render({ canvasContext: c.getContext('2d'), viewport: vp })
      await task.promise.then(() => wm(c)).catch(() => {})
    }, { rootMargin: '300px' })
    io.observe(c)
    return () => { io.disconnect(); task?.cancel() }
  }, [doc, n, wm])
  return (
    <button type="button" id={`thumb-${n}`} onClick={() => onGo(n)} aria-label={label} aria-current={active ? 'page' : undefined}
      className={`block w-full p-3 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FF4D4D] focus-visible:-outline-offset-2 ${active ? 'bg-[#AAFF00] text-[#0A0A0A]' : 'hover:bg-neutral-100 dark:hover:bg-neutral-800'}`}>
      <canvas ref={ref} className="block w-full h-auto bg-white border-2 border-[#0A0A0A] pointer-events-none" />
      <span className="block mt-1 text-[13px] font-semibold tabular-nums">{n}</span>
    </button>
  )
}

export default function ProtectedNotesViewer({ streamUrl, userId, userEmail, noteTitle }) {
  const { t, lang } = useLang()
  const rootRef = useRef(null)
  const stageRef = useRef(null)   // area del documento: sfocata quando la scheda è nascosta
  const scrollRef = useRef(null)  // contenitore di PDFViewer: pdf.js lo vuole position:absolute
  const findRef = useRef(null)
  const pdf = useRef(null)        // { V, viewer, eventBus }
  const [doc, setDoc] = useState(null)
  const [pages, setPages] = useState(0)
  const [page, setPage] = useState(1)
  const [pageInput, setPageInput] = useState('1')
  const [scale, setScale] = useState('page-width')
  const [single, setSingle] = useState(false)
  const [thumbs, setThumbs] = useState(false)
  const [toc, setToc] = useState(false)          // pannello Indice (alternativo alle miniature)
  const [outline, setOutline] = useState(null)   // voci dell'indice del PDF; [] se non c'è
  const [finding, setFinding] = useState(false)
  const [query, setQuery] = useState('')
  const [matches, setMatches] = useState({ current: 0, total: 0 })
  const [full, setFull] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)

  // ── DRM: tasto destro, scorciatoie di salvataggio/stampa, sfocatura a scheda nascosta (invariati) ──
  useEffect(() => {
    const block = e => e.preventDefault()
    document.addEventListener('contextmenu', block)
    return () => document.removeEventListener('contextmenu', block)
  }, [])
  useEffect(() => {
    const onKey = e => {
      if (e.code === 'PrintScreen' || e.code === 'F12') { e.preventDefault(); return }
      const mod = e.metaKey || e.ctrlKey
      if (mod && (e.code === 'KeyS' || e.code === 'KeyP')) { e.preventDefault(); return }
      if (e.metaKey && e.shiftKey && ['Digit3', 'Digit4', 'Digit5'].includes(e.code)) e.preventDefault()
    }
    document.addEventListener('keydown', onKey, { capture: true })
    return () => document.removeEventListener('keydown', onKey, { capture: true })
  }, [])
  useEffect(() => {
    const onVis = () => { if (stageRef.current) stageRef.current.style.filter = document.hidden ? 'blur(20px)' : 'none' }
    document.addEventListener('visibilitychange', onVis)
    return () => document.removeEventListener('visibilitychange', onVis)
  }, [])

  // ── Filigrana: email (o id) e data, obliqua -30°, ripetuta; ridisegnata a ogni rendering di pagina ──
  const drawWatermark = useCallback((canvas) => {
    const ctx = canvas.getContext('2d')
    const w = canvas.width
    const h = canvas.height
    const label = userEmail ?? `uid:${(userId ?? '').slice(0, 12)}`
    const line1 = `ASSUML • ${label}`
    const line2 = `${t('pay.wmPersonal')} • ${new Date().toLocaleDateString(dateLocale(lang))}`
    const fontSize = Math.max(8, Math.round(w * 0.016))
    ctx.save()
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.globalAlpha = 0.25
    ctx.fillStyle = '#1a1a1a'
    ctx.font = `${fontSize}px Arial, sans-serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.translate(w / 2, h / 2)
    ctx.rotate(-Math.PI / 6)
    const stepX = Math.round(w * 0.55)
    const stepY = Math.round(h * 0.22)
    const cols = Math.ceil(w / stepX) + 2
    const rows = Math.ceil(h / stepY) + 2
    for (let r = -rows; r <= rows; r++) {
      for (let c = -cols; c <= cols; c++) {
        ctx.fillText(line1, c * stepX, r * stepY - fontSize * 0.7)
        ctx.fillText(line2, c * stepX, r * stepY + fontSize * 0.7)
      }
    }
    ctx.restore()
  }, [userId, userEmail, t, lang])
  // il viewer si crea una volta sola: legge la filigrana corrente da qui
  const wmRef = useRef(drawWatermark)
  useEffect(() => { wmRef.current = drawWatermark }, [drawWatermark])
  const wm = useCallback((c) => wmRef.current(c), [])

  // ── Caricamento: stesso stream autenticato di prima, poi PDFViewer di pdf.js ──
  useEffect(() => {
    if (!streamUrl) return
    let cancelled = false
    let loaded = null
    ;(async () => {
      try {
        setLoading(true)
        const pdfjsLib = await import('pdfjs-dist')
        pdfjsLib.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.mjs', import.meta.url).href
        // pdf_viewer.mjs legge pdf.js da globalThis.pdfjsLib: va impostato prima di importarlo
        globalThis.pdfjsLib = pdfjsLib
        const V = await import('pdfjs-dist/web/pdf_viewer.mjs')
        loaded = await pdfjsLib.getDocument({ url: streamUrl, withCredentials: true }).promise
        if (cancelled) { loaded.destroy(); return }
        const eventBus = new V.EventBus()
        // link esterni del PDF in una nuova scheda, senza referrer (l'URL dell'appunto non esce)
        const linkService = new V.PDFLinkService({ eventBus, externalLinkTarget: V.LinkTarget.BLANK, externalLinkRel: 'noopener noreferrer nofollow' })
        const findController = new V.PDFFindController({ eventBus, linkService })
        // link del PDF attivi (indice, rimandi tra pagine, siti esterni); niente moduli compilabili (ENABLE, non ENABLE_FORMS).
        // Livello di testo solo per evidenziare la ricerca: resta non selezionabile e la copia è bloccata.
        const viewer = new V.PDFViewer({ container: scrollRef.current, eventBus, linkService, findController, annotationMode: pdfjsLib.AnnotationMode.ENABLE, textLayerMode: 1, removePageBorders: true })
        linkService.setViewer(viewer)
        eventBus.on('pagesinit', () => { viewer.currentScaleValue = 'page-width' })
        eventBus.on('pagerendered', ({ source }) => { if (source.canvas) wmRef.current(source.canvas) })
        eventBus.on('pagechanging', ({ pageNumber }) => setPage(pageNumber))
        eventBus.on('scalechanging', ({ scale: s, presetValue }) => setScale(PRESETS.includes(presetValue) ? presetValue : s))
        eventBus.on('updatefindmatchescount', ({ matchesCount }) => setMatches(matchesCount))
        eventBus.on('updatefindcontrolstate', ({ matchesCount }) => { if (matchesCount) setMatches(matchesCount) })
        viewer.setDocument(loaded)
        linkService.setDocument(loaded)
        loaded.getOutline().then(o => { if (!cancelled) setOutline(o ?? []) }).catch(() => { if (!cancelled) setOutline([]) })
        pdf.current = { V, viewer, eventBus, linkService }
        setDoc(loaded)
        setPages(loaded.numPages)
        setLoading(false)
      } catch (e) {
        if (!cancelled) { setError(e?.message || 'Errore'); setLoading(false) }
      }
    })()
    return () => {
      cancelled = true
      pdf.current?.viewer?.cleanup?.()
      pdf.current = null
      loaded?.destroy?.()
    }
  }, [streamUrl])

  // miniature aperte di default da tablet in su
  useEffect(() => { if (window.matchMedia('(min-width: 768px)').matches) setThumbs(true) }, [])
  useEffect(() => {
    setPageInput(String(page))
    if (thumbs) document.getElementById(`thumb-${page}`)?.scrollIntoView({ block: 'nearest' })
  }, [page, thumbs])

  const go = useCallback((n) => {
    const x = pdf.current?.viewer
    if (x && Number.isFinite(n)) x.currentPageNumber = Math.min(Math.max(1, n), x.pagesCount)
  }, [])
  const step = useCallback((d) => { const x = pdf.current?.viewer; if (x) go(x.currentPageNumber + d) }, [go])
  // voce dell'indice: stessa navigazione dei link interni; su telefono il pannello si chiude per lasciare spazio alla pagina
  const goDest = useCallback((dest) => {
    Promise.resolve(pdf.current?.linkService.goToDestination(dest)).catch(() => {})
    if (window.matchMedia('(max-width: 767px)').matches) setToc(false)
  }, [])
  const zoom = useCallback((dir) => {
    const x = pdf.current?.viewer
    if (!x) return
    const cur = x.currentScale
    const next = dir > 0 ? ZOOMS.find(z => z > cur + 0.01) : [...ZOOMS].reverse().find(z => z < cur - 0.01)
    if (next) x.currentScale = next
  }, [])
  const fit = useCallback((mode) => { const x = pdf.current?.viewer; if (x) x.currentScaleValue = mode }, [])
  const rotate = useCallback(() => { const x = pdf.current?.viewer; if (x) x.pagesRotation = (x.pagesRotation + 90) % 360 }, [])
  const toggleSingle = useCallback(() => {
    const p = pdf.current
    if (!p) return
    const next = p.viewer.scrollMode !== p.V.ScrollMode.PAGE
    p.viewer.scrollMode = next ? p.V.ScrollMode.PAGE : p.V.ScrollMode.VERTICAL
    setSingle(next)
  }, [])
  const find = useCallback((type, prev, q) => {
    pdf.current?.eventBus.dispatch('find', { source: null, type, query: q, caseSensitive: false, entireWord: false, highlightAll: true, findPrevious: prev, matchDiacritics: false })
  }, [])
  const openFind = useCallback(() => { setFinding(true); setTimeout(() => findRef.current?.focus(), 0) }, [])
  const closeFind = useCallback(() => {
    setFinding(false)
    setMatches({ current: 0, total: 0 })
    pdf.current?.eventBus.dispatch('findbarclose', { source: null })
  }, [])
  const toggleFull = useCallback(() => {
    if (document.fullscreenElement) document.exitFullscreen?.()
    else rootRef.current?.requestFullscreen?.()
  }, [])

  // ricerca mentre si scrive (pdf.js evidenzia tutte le occorrenze e salta alla prima)
  useEffect(() => {
    if (!finding) return
    const id = setTimeout(() => find('', false, query), 250)
    return () => clearTimeout(id)
  }, [query, finding, find])

  // schermo intero: le modalità "adatta" si ricalcolano sulla nuova misura
  useEffect(() => {
    const onFs = () => {
      setFull(document.fullscreenElement === rootRef.current)
      const x = pdf.current?.viewer
      if (x && PRESETS.includes(x.currentScaleValue)) requestAnimationFrame(() => { x.currentScaleValue = x.currentScaleValue })
    }
    document.addEventListener('fullscreenchange', onFs)
    return () => document.removeEventListener('fullscreenchange', onFs)
  }, [])

  // tastiera, come Acrobat: frecce e Pag su/giù per le pagine, + e − per lo zoom, R ruota, Ctrl/⌘+F cerca
  useEffect(() => {
    const onKey = (e) => {
      const mod = e.metaKey || e.ctrlKey
      if (mod && e.code === 'KeyF') { e.preventDefault(); openFind(); return }
      if (e.key === 'Escape' && finding) { closeFind(); return }
      if (e.target?.closest?.('input, select, textarea')) return
      if (mod && (e.key === '+' || e.key === '=')) { e.preventDefault(); zoom(1); return }
      if (mod && e.key === '-') { e.preventDefault(); zoom(-1); return }
      if (mod && e.key === '0') { e.preventDefault(); fit('page-width'); return }
      if (mod || e.altKey) return
      if (e.key === 'ArrowRight' || e.key === 'PageDown') { e.preventDefault(); step(1) }
      else if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); step(-1) }
      else if (e.key === 'Home') { e.preventDefault(); go(1) }
      else if (e.key === 'End') { e.preventDefault(); go(Number.MAX_SAFE_INTEGER) }
      else if (e.key === '+' || e.key === '=') zoom(1)
      else if (e.key === '-') zoom(-1)
      else if (e.key === 'r' || e.key === 'R') rotate()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [finding, go, step, zoom, fit, rotate, openFind, closeFind])

  const ready = !loading && !error
  const sel = PRESETS.includes(scale) ? scale : String(scale)
  const custom = !PRESETS.includes(scale) && !ZOOMS.includes(scale)

  return (
    <div ref={rootRef} className="flex flex-col h-full bg-[#F5F5F5] dark:bg-[#1A1A1A] text-[#0A0A0A] dark:text-white select-none" onCopy={e => e.preventDefault()}>
      <style>{`@media print { body { display: none !important; } }
.pdfViewer .textLayer, .pdfViewer .textLayer * { -webkit-user-select: none !important; user-select: none !important; }
.pdfViewer .textLayer { --highlight-bg-color: rgb(170 255 0 / 0.55); --highlight-selected-bg-color: rgb(255 77 77 / 0.55); }
.pdfViewer .annotationLayer .linkAnnotation > a:focus-visible { outline: 2px solid #FF4D4D; outline-offset: 1px; }`}</style>

      <div role="toolbar" aria-label={t('nota.vToolbar')} className="flex flex-wrap items-center gap-2 px-3 py-2 border-b-2 border-[#0A0A0A] dark:border-white bg-white dark:bg-[#121212]">
        <button type="button" onClick={() => { setToc(false); setThumbs(s => !s) }} aria-pressed={thumbs} aria-label={t('nota.vThumbs')} title={t('nota.vThumbs')} className={`${ctl} ${thumbs ? on : idle}`}>▦</button>
        <button type="button" onClick={() => { setThumbs(false); setToc(s => !s) }} disabled={!outline?.length} aria-pressed={toc} aria-label={outline && !outline.length ? t('nota.vNoOutline') : t('nota.vOutline')} title={outline && !outline.length ? t('nota.vNoOutline') : t('nota.vOutline')} className={`${ctl} ${toc ? on : idle}`}>☰</button>
        <p className="min-w-0 flex-1 basis-40 truncate font-display font-extrabold text-base md:text-lg">{noteTitle}</p>
        <div className="flex items-center gap-1">
          <button type="button" onClick={() => step(-1)} disabled={!ready || page <= 1} aria-label={t('nota.vPrev')} title={t('nota.vPrev')} className={`${ctl} ${idle}`}>‹</button>
          <label htmlFor="pdf-page" className="sr-only">{t('nota.vPage')}</label>
          <input id="pdf-page" inputMode="numeric" value={pageInput} disabled={!ready}
            onChange={e => setPageInput(e.target.value.replace(/\D/g, ''))}
            onKeyDown={e => { if (e.key === 'Enter') { go(parseInt(pageInput, 10)); e.currentTarget.blur() } }}
            onBlur={() => setPageInput(String(page))}
            className={`${field} w-14 text-center tabular-nums`} />
          <span className="px-1 text-sm tabular-nums whitespace-nowrap">{t('nota.vOf', { n: pages || '…' })}</span>
          <button type="button" onClick={() => step(1)} disabled={!ready || page >= pages} aria-label={t('nota.vNext')} title={t('nota.vNext')} className={`${ctl} ${idle}`}>›</button>
        </div>
        <div className="flex items-center gap-1">
          <button type="button" onClick={() => zoom(-1)} disabled={!ready} aria-label={t('nota.vZoomOut')} title={t('nota.vZoomOut')} className={`${ctl} ${idle}`}>−</button>
          <label htmlFor="pdf-zoom" className="sr-only">{t('nota.vZoom')}</label>
          {/* sotto i 640 px restano − e +: la barra sta in tre righe invece di quattro */}
          <select id="pdf-zoom" value={sel} disabled={!ready} className={`${field} w-48 hidden sm:block`}
            onChange={e => { const val = e.target.value; if (PRESETS.includes(val)) fit(val); else if (pdf.current) pdf.current.viewer.currentScale = Number(val) }}>
            <option value="page-width">{t('nota.vFitWidth')}</option>
            <option value="page-fit">{t('nota.vFitPage')}</option>
            {custom && <option value={sel}>{Math.round(scale * 100)}%</option>}
            {ZOOMS.map(z => <option key={z} value={String(z)}>{Math.round(z * 100)}%</option>)}
          </select>
          <button type="button" onClick={() => zoom(1)} disabled={!ready} aria-label={t('nota.vZoomIn')} title={t('nota.vZoomIn')} className={`${ctl} ${idle}`}>+</button>
        </div>
        <div className="flex items-center gap-1">
          <button type="button" onClick={rotate} disabled={!ready} aria-label={t('nota.vRotate')} title={t('nota.vRotate')} className={`${ctl} ${idle}`}>↻</button>
          <button type="button" onClick={toggleSingle} disabled={!ready} aria-pressed={single} aria-label={t('nota.vSingle')} title={t('nota.vSingle')} className={`${ctl} ${single ? on : idle}`}>▭</button>
          <button type="button" onClick={finding ? closeFind : openFind} disabled={!ready} aria-pressed={finding} aria-label={t('nota.vSearch')} title={t('nota.vSearch')} className={`${ctl} ${finding ? on : idle}`}>⌕</button>
          <button type="button" onClick={toggleFull} aria-pressed={full} aria-label={full ? t('nota.vExitFull') : t('nota.vFull')} title={full ? t('nota.vExitFull') : t('nota.vFull')} className={`${ctl} ${full ? on : idle}`}>⤢</button>
        </div>
      </div>

      {finding && (
        <div className="flex flex-wrap items-center gap-2 px-3 py-2 border-b-2 border-[#0A0A0A] dark:border-white bg-white dark:bg-[#121212]">
          <label htmlFor="pdf-find" className="sr-only">{t('nota.vSearch')}</label>
          <input id="pdf-find" ref={findRef} type="search" value={query} placeholder={t('nota.vSearchPh')}
            onChange={e => setQuery(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); find('again', e.shiftKey, query) } }}
            className={`${field} w-64 max-w-full`} />
          <button type="button" onClick={() => find('again', true, query)} disabled={!matches.total} aria-label={t('nota.vFindPrev')} title={t('nota.vFindPrev')} className={`${ctl} ${idle}`}>‹</button>
          <button type="button" onClick={() => find('again', false, query)} disabled={!matches.total} aria-label={t('nota.vFindNext')} title={t('nota.vFindNext')} className={`${ctl} ${idle}`}>›</button>
          <p role="status" aria-live="polite" className="text-sm font-semibold tabular-nums">{query ? (matches.total ? t('nota.vMatches', matches) : t('nota.vNoMatch')) : ''}</p>
          <button type="button" onClick={closeFind} aria-label={t('nota.vClose')} title={t('nota.vClose')} className={`${ctl} ${idle} ml-auto`}>✕</button>
        </div>
      )}

      <div className="flex-1 min-h-0 flex">
        {thumbs && (
          <nav aria-label={t('nota.vThumbs')} className="w-36 md:w-44 shrink-0 overflow-y-auto border-r-2 border-[#0A0A0A] dark:border-white bg-white dark:bg-[#121212]">
            {doc && (
              <ol>
                {Array.from({ length: pages }, (_, k) => k + 1).map(n => (
                  <li key={n}><Thumb doc={doc} n={n} active={n === page} onGo={go} wm={wm} label={t('nota.vThumbPage', { n })} /></li>
                ))}
              </ol>
            )}
          </nav>
        )}
        {toc && outline?.length > 0 && (
          <nav aria-label={t('nota.vOutline')} className="w-56 md:w-64 shrink-0 overflow-y-auto py-2 border-r-2 border-[#0A0A0A] dark:border-white bg-white dark:bg-[#121212]">
            <Outline items={outline} onGo={goDest} newTab={t('nota.vNewTab')} />
          </nav>
        )}
        <div ref={stageRef} className="relative flex-1 min-w-0 transition-[filter]">
          <div ref={scrollRef} className="absolute inset-0 overflow-auto"><div className="pdfViewer" /></div>
          {loading && (
            <p className="absolute inset-0 flex items-center justify-center text-sm font-semibold">{t('pay.loading')}</p>
          )}
          {error && (
            <p role="alert" className="absolute inset-x-0 top-16 mx-auto max-w-md px-6 text-sm font-semibold text-center">{error}</p>
          )}
        </div>
      </div>

      <p className="py-1.5 px-3 text-center bg-[#0A0A0A] text-white text-[13px]">
        {t('pay.drmNotice')}<span className="hidden md:inline"> · {t('nota.vKeys')}</span>
      </p>
    </div>
  )
}
