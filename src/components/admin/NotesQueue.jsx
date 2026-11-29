'use client'
import { useState, useEffect, useRef, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import { AdminHeader, EmptyState, Kbd, Tag, btn, btnApprove, btnDanger, btnLink, chip, inputCls, labelCls, hintCls, mutedCls, ruleCls, errorCls, focusRing } from '@/components/admin/parts'
import { useNotice, Notice, InfoDialog, useDelayedCommit, PendingBar, isTyping, COMMIT_DELAY_MS } from '@/components/admin/ui'
import { ageLabel, formatMoney, formatSize, shortEtag, hhmm, plural, DEFAULT_FILTERS, pickNote, filterQueue, authorCounts, quickSelect, groupSummary } from '@/lib/adminutil.mjs'
import QueueFilters from '@/components/admin/QueueFilters'

const QUICK_REASONS = ['PDF illeggibile', 'Contenuto protetto da diritti', 'Duplicato', 'Non pertinente']
const DELAY_S = COMMIT_DELAY_MS / 1000
const QUICK = [
  { kind: 'all', label: 'Tutte le visibili' },
  { kind: 'none', label: 'Nessuna' },
  { kind: 'invert', label: 'Inverti' },
  { kind: 'free', label: 'Solo gratuite' },
  { kind: 'old7', label: 'Più vecchie di 7 giorni' },
  { kind: 'author', label: 'Stesso autore della nota aperta' },
]
const checkCls = 'w-5 h-5 accent-neutral-900 dark:accent-white'

// Rifiuto di gruppo: un motivo comune obbligatorio, poi un solo invio ritardato per tutto il gruppo
function BulkRejectDialog({ open, count, reason, error, onReason, onSubmit, onClose }) {
  const ref = useRef(null)
  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) d.showModal()
    if (!open && d.open) d.close()
  }, [open])
  const what = plural(count, 'appunto', 'appunti')
  return (
    <dialog ref={ref} onClose={onClose} aria-labelledby="bulk-title"
      className="p-0 border-2 border-neutral-900 dark:border-white bg-white dark:bg-[#121212] text-neutral-900 dark:text-white w-[calc(100%-2rem)] max-w-lg backdrop:bg-black/60">
      {open && (
        <form onSubmit={onSubmit} noValidate className="p-6 space-y-3">
          <h2 id="bulk-title" className="text-xl">Rifiuta {what}</h2>
          <p className="text-[15px]">Lo stesso motivo arriva a tutti gli autori. Il rifiuto parte dopo {DELAY_S} secondi e si può annullare.</p>
          <label htmlFor="bulk-reason" className={labelCls}>Motivo del rifiuto (obbligatorio)</label>
          <p id="bulk-hint" className={hintCls}>Da 3 a 500 caratteri.</p>
          <div role="group" aria-label="Motivi rapidi" className="flex flex-wrap gap-2">
            {QUICK_REASONS.map(r => <button key={r} type="button" className={chip} onClick={() => onReason(r)}>{r}</button>)}
          </div>
          <textarea id="bulk-reason" autoFocus rows={3} maxLength={500} value={reason} onChange={e => onReason(e.target.value)}
            aria-invalid={error || undefined} aria-describedby={error ? 'bulk-hint bulk-error' : 'bulk-hint'} className={`${inputCls} resize-y`} />
          {error && <p id="bulk-error" role="alert" className={errorCls}>Scrivi un motivo di almeno 3 caratteri.</p>}
          <div className="flex flex-wrap justify-end gap-3">
            <button type="button" onClick={onClose} className={btn}>Annulla</button>
            <button type="submit" className={btnDanger}>Rifiuta {what}</button>
          </div>
        </form>
      )}
    </dialog>
  )
}

export default function NotesQueue({ initialNotes, now }) {
  const router = useRouter()
  const [notes, setNotes] = useState(initialNotes)
  const [selectedId, setSelectedId] = useState(initialNotes[0]?.id ?? null)
  // anteprima per nota: { status: 'loading' | 'ok' | 'error', url, etag, at, size, error }. In memoria resta solo il PDF della nota aperta.
  const [previews, setPreviews] = useState({})
  // note visionate in questa pagina: id -> { etag, at }. L'approvazione di gruppo usa SOLO questi ETag.
  const [seen, setSeen] = useState({})
  const [reasons, setReasons] = useState({})
  const [reasonError, setReasonError] = useState(false)
  const [helpOpen, setHelpOpen] = useState(false)
  const [filters, setFilters] = useState(DEFAULT_FILTERS)
  const [checked, setChecked] = useState({})
  // invii di gruppo programmati: gid -> id delle note
  const [groups, setGroups] = useState({})
  const [bulkOpen, setBulkOpen] = useState(false)
  const [bulkReason, setBulkReason] = useState('')
  const [bulkError, setBulkError] = useState(false)
  const { notice, notify, close } = useNotice()
  const { pending: scheduled, schedule, cancel, secondsLeft, fractionLeft } = useDelayedCommit()
  const urls = useRef({})
  const reasonRef = useRef(null)
  const detailRef = useRef(null)
  const allRef = useRef(null)

  // invii in sospeso per nota: singoli (chiave = id) e membri di un gruppo (con gid)
  const pending = {}
  for (const [k, v] of Object.entries(scheduled)) {
    if (groups[k]) groups[k].forEach(id => { pending[id] = { ...v, gid: k } })
    else pending[k] = v
  }
  const visible = filterQueue(notes, filters, now, pickNote)
  const visibleIds = visible.map(n => n.id).join(',')
  const authors = authorCounts(notes, pickNote)
  const selected = notes.find(n => n.id === selectedId) ?? null
  const preview = selected ? previews[selected.id] : undefined
  const sending = notes.filter(n => pending[n.id]).length
  const reason = selected ? (reasons[selected.id] ?? '') : ''
  // le azioni di gruppo valgono solo per le righe visibili, selezionate e non già in invio
  const chosen = visible.filter(n => checked[n.id] && !pending[n.id])
  const ready = chosen.filter(n => seen[n.id])
  const allChecked = visible.length > 0 && visible.every(n => checked[n.id])
  const someChecked = visible.some(n => checked[n.id])

  const dropPreview = useCallback((id) => {
    if (urls.current[id]) { URL.revokeObjectURL(urls.current[id]); delete urls.current[id] }
    setPreviews(p => { const n = { ...p }; delete n[id]; return n })
    setSeen(s => { const n = { ...s }; delete n[id]; return n })
  }, [])

  // libera il PDF di una nota non più aperta: l'ETag visionato resta in seen
  const releaseBlob = useCallback((id) => {
    if (urls.current[id]) { URL.revokeObjectURL(urls.current[id]); delete urls.current[id] }
    setPreviews(p => { const n = { ...p }; delete n[id]; return n })
  }, [])

  // L'approvazione vale solo per il file visionato: si conserva l'ETag letto da /stream
  const loadPreview = useCallback(async (id) => {
    setPreviews(p => ({ ...p, [id]: { status: 'loading' } }))
    try {
      const res = await fetch(`/api/notes/${id}/stream`)
      const etag = res.headers.get('x-file-etag')
      if (!res.ok || !etag) {
        const j = await res.json().catch(() => ({}))
        throw new Error(j.error ?? 'File non disponibile')
      }
      const blob = await res.blob()
      const url = URL.createObjectURL(new Blob([blob], { type: 'application/pdf' }))
      if (urls.current[id]) URL.revokeObjectURL(urls.current[id])
      urls.current[id] = url
      const at = new Date()
      setPreviews(p => ({ ...p, [id]: { status: 'ok', url, etag, at, size: blob.size } }))
    } catch (e) {
      setPreviews(p => ({ ...p, [id]: { status: 'error', error: e.message || 'File non disponibile' } }))
      setSeen(s => { const n = { ...s }; delete n[id]; return n })
    }
  }, [])

  // l'anteprima si carica da sola quando si apre una nota; i PDF delle altre si liberano
  useEffect(() => { if (selectedId && !previews[selectedId]) loadPreview(selectedId) }, [selectedId, previews, loadPreview])
  // visionata = anteprima mostrata per la nota aperta: un caricamento finito dopo essere passati a un'altra nota non conta
  useEffect(() => {
    if (!selectedId || preview?.status !== 'ok') return
    setSeen(s => (s[selectedId]?.etag === preview.etag ? s : { ...s, [selectedId]: { etag: preview.etag, at: preview.at } }))
  }, [selectedId, preview])
  useEffect(() => { Object.keys(urls.current).forEach(id => { if (id !== selectedId) releaseBlob(id) }) }, [selectedId, releaseBlob])
  // se la nota aperta esce dalla coda o dai filtri si passa alla prima visibile
  useEffect(() => { if (!visible.some(n => n.id === selectedId)) setSelectedId(visible[0]?.id ?? null) }, [visibleIds, selectedId])
  useEffect(() => { if (allRef.current) allRef.current.indeterminate = someChecked && !allChecked }, [someChecked, allChecked])
  useEffect(() => () => { Object.values(urls.current).forEach(u => URL.revokeObjectURL(u)) }, [])

  function removeNote(id) {
    setNotes(ns => ns.filter(n => n.id !== id))
    dropPreview(id)
  }

  // Esito: 'ok' | 'gone' (già moderata) | 'changed' (file cambiato o assente) | 'net' | 'error'. quiet = parte di un gruppo: nessun messaggio singolo.
  async function moderate(id, action, reasonText, etag, quiet = false) {
    const res = await fetch(`/api/admin/notes/${id}/moderate`, {
      method:  'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify({ action, expectedEtag: etag, ...(action === 'reject' ? { reason: reasonText } : {}) }),
    }).catch(() => null)
    if (!res) {
      if (!quiet) notify('error', 'Rete non disponibile: azione non inviata, la nota resta in coda. Riprova.')
      return 'net'
    }
    if (res.ok) {
      removeNote(id)
      if (!quiet) { notify('ok', action === 'approve' ? 'Appunto approvato.' : "Appunto rifiutato: l'autore vedrà il motivo."); router.refresh() }
      return 'ok'
    }
    const json = await res.json().catch(() => ({}))
    // 409 ha tre cause: solo "Nota già moderata" toglie la riga; file cambiato o assente richiede una nuova visione
    if (res.status === 409 && json.error === 'Nota già moderata') {
      removeNote(id)
      if (!quiet) { notify('error', 'Già moderata da un altro admin: la nota è stata tolta dalla coda.'); router.refresh() }
      return 'gone'
    }
    if (res.status === 409) {
      dropPreview(id)
      if (!quiet) { setSelectedId(id); notify('error', `${json.error ?? 'Il file è cambiato'}. Anteprima ricaricata: rivedi il file prima di approvare.`) }
      return 'changed'
    }
    if (!quiet) notify('error', json.error ?? 'Operazione non riuscita')
    return 'error'
  }

  function nextAfter(id) {
    const idx = visible.findIndex(n => n.id === id)
    const free = visible.filter(n => n.id !== id && !pending[n.id])
    return free.find(n => visible.indexOf(n) > idx) ?? free[0] ?? null
  }

  function approve() {
    if (!selected || pending[selected.id] || preview?.status !== 'ok') return
    const id = selected.id
    const etag = preview.etag
    schedule(id, 'Approvazione', () => moderate(id, 'approve', '', etag))
    notify('ok', `Approvazione tra ${DELAY_S} secondi.`, { label: 'Annulla', onClick: () => undo(id) })
    const nx = nextAfter(id)
    if (nx) setSelectedId(nx.id)
    detailRef.current?.focus({ preventScroll: true })
  }

  function reject(e) {
    if (e) e.preventDefault()
    if (!selected || pending[selected.id]) return
    const text = reason.trim()
    if (text.length < 3) { setReasonError(true); reasonRef.current?.focus(); return }
    setReasonError(false)
    const id = selected.id
    const etag = preview?.etag
    schedule(id, 'Rifiuto', () => moderate(id, 'reject', text, etag))
    notify('ok', `Rifiuto tra ${DELAY_S} secondi.`, { label: 'Annulla', onClick: () => undo(id) })
    const nx = nextAfter(id)
    if (nx) setSelectedId(nx.id)
    detailRef.current?.focus({ preventScroll: true })
  }

  function undo(id) {
    if (cancel(id)) notify('ok', 'Invio annullato: resta tutto in coda.')
  }

  // Le PATCH del gruppo partono una alla volta allo scadere dell'attesa; un solo riepilogo alla fine
  async function runGroup(items, action, reasonText) {
    const tally = { ok: 0, gone: 0, changed: 0, net: 0, error: 0 }
    // l'invio è partito: le note escono dalla selezione, così la barra di gruppo non le ripropone mentre le PATCH sono in corso
    setChecked(c => { const n = { ...c }; for (const it of items) delete n[it.id]; return n })
    for (const it of items) tally[await moderate(it.id, action, reasonText, it.etag, true)]++
    const s = groupSummary(tally, action)
    notify(s.type, s.msg)
    router.refresh()
  }

  function scheduleGroup(items, action, reasonText) {
    const gid = `g${Date.now()}`
    const what = plural(items.length, 'appunto', 'appunti')
    const label = action === 'approve' ? `Approvazione di ${what}` : `Rifiuto di ${what}`
    setGroups(g => ({ ...g, [gid]: items.map(i => i.id) }))
    schedule(gid, label, () => runGroup(items, action, reasonText))
    notify('ok', `${label} tra ${DELAY_S} secondi.`, { label: 'Annulla', onClick: () => undo(gid) })
  }

  // approvazione di gruppo: solo note selezionate E visionate; l'ETag di ciascuna è quello visionato, catturato adesso
  function approveGroup() {
    const items = ready.map(n => ({ id: n.id, etag: seen[n.id].etag }))
    if (items.length) scheduleGroup(items, 'approve', '')
  }

  function rejectGroup(e) {
    e.preventDefault()
    const text = bulkReason.trim()
    if (text.length < 3) { setBulkError(true); return }
    const items = chosen.map(n => ({ id: n.id }))
    if (!items.length) { setBulkOpen(false); return }
    setBulkOpen(false)
    setBulkError(false)
    setBulkReason('')
    scheduleGroup(items, 'reject', text)
  }

  function toggle(id) {
    setChecked(c => ({ ...c, [id]: !c[id] }))
  }

  function toggleAll() {
    setChecked(allChecked ? {} : Object.fromEntries(visible.map(n => [n.id, true])))
  }

  function applyQuick(kind) {
    const ids = quickSelect(kind, visible, checked, now, pickNote, selected ? pickNote(selected).authorKey : '')
    setChecked(Object.fromEntries(ids.map(i => [i, true])))
  }

  function nextToView() {
    const n = chosen.find(x => !seen[x.id])
    if (n) select(n.id)
  }

  function select(id) {
    setSelectedId(id)
    setReasonError(false)
    if (window.matchMedia('(max-width: 1023px)').matches) detailRef.current?.scrollIntoView({ block: 'start' })
  }

  // Scorciatoie: J/K naviga tra le visibili, X seleziona, V ricarica, A approva, R motivo, U annulla, ? elenco. Mai dentro i campi o con un dialogo aperto.
  useEffect(() => {
    function onKey(e) {
      if (e.metaKey || e.ctrlKey || e.altKey || isTyping(e) || document.querySelector('dialog[open]')) return
      const k = e.key.toLowerCase()
      if (k === 'j' || k === 'k') {
        e.preventDefault()
        const idx = visible.findIndex(n => n.id === selectedId)
        const nx = visible[Math.min(visible.length - 1, Math.max(0, idx + (k === 'j' ? 1 : -1)))]
        if (nx) setSelectedId(nx.id)
      } else if (k === 'a') { e.preventDefault(); approve() }
      else if (k === 'r') { e.preventDefault(); reasonRef.current?.focus() }
      else if (k === 'u') { e.preventDefault(); undo() }
      else if (k === 'x') { if (selectedId) { e.preventDefault(); toggle(selectedId) } }
      else if (k === 'v') { if (selectedId) { e.preventDefault(); loadPreview(selectedId) } }
      else if (e.key === '?') { e.preventDefault(); setHelpOpen(true) }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const viewed = preview?.status === 'ok'
  const selPending = selected ? pending[selected.id] : null
  const selKey = selPending?.gid ?? selected?.id

  return (
    <>
      <AdminHeader title="Appunti da moderare">
        <button type="button" onClick={() => setHelpOpen(true)} className={btnLink}>Scorciatoie <Kbd>?</Kbd></button>
      </AdminHeader>
      <Notice notice={notice} onClose={close} />
      <InfoDialog open={helpOpen} onClose={() => setHelpOpen(false)} title="Scorciatoie da tastiera">
        <dl className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-2 text-sm">
          <dt><Kbd>J</Kbd> / <Kbd>K</Kbd></dt><dd>Nota successiva / precedente tra quelle visibili</dd>
          <dt><Kbd>X</Kbd></dt><dd>Seleziona o deseleziona la nota aperta</dd>
          <dt><Kbd>V</Kbd></dt><dd>Ricarica l'anteprima</dd>
          <dt><Kbd>A</Kbd></dt><dd>Approva (solo dopo aver visionato il file)</dd>
          <dt><Kbd>R</Kbd></dt><dd>Scrivi il motivo del rifiuto</dd>
          <dt><Kbd>U</Kbd></dt><dd>Annulla l'ultimo invio in sospeso (anche di gruppo)</dd>
          <dt><Kbd>?</Kbd></dt><dd>Mostra questo elenco</dd>
        </dl>
        <p className={hintCls}>Le scorciatoie non funzionano mentre scrivi in un campo o nella ricerca.</p>
      </InfoDialog>
      <BulkRejectDialog open={bulkOpen} count={chosen.length} reason={bulkReason} error={bulkError}
        onReason={v => { setBulkReason(v); setBulkError(false) }} onSubmit={rejectGroup} onClose={() => setBulkOpen(false)} />

      {notes.length === 0 ? (
        <EmptyState>Nessun appunto da moderare. I nuovi caricamenti compaiono qui.</EmptyState>
      ) : (
        <div className="lg:grid lg:grid-cols-[360px_minmax(0,1fr)] lg:items-start">
          <div id="coda-lista" className={`flex flex-col border-b lg:border-b-0 lg:border-r ${ruleCls} lg:sticky lg:top-14 lg:h-[calc(100vh-3.5rem)]`}>
            <QueueFilters id="nf" filters={filters} onChange={setFilters} authors={authors} searchLabel="Cerca per titolo, autore o email"
              shown={visible.length} total={notes.length} note={sending > 0 ? ` · ${sending} in invio` : ''} />

            <div className={`shrink-0 px-4 py-2 border-b ${ruleCls} space-y-2`}>
              <label className="min-h-11 inline-flex items-center gap-3 text-sm font-semibold text-neutral-900 dark:text-white cursor-pointer">
                <input ref={allRef} type="checkbox" checked={allChecked} onChange={toggleAll} disabled={visible.length === 0} className={checkCls} />
                Seleziona tutte le visibili
              </label>
              <details className="group">
                <summary className={`min-h-11 flex items-center justify-between gap-2 cursor-pointer text-sm font-semibold text-neutral-900 dark:text-white ${focusRing}`}>
                  <span>Selezione rapida</span>
                  <span aria-hidden="true" className="group-open:rotate-180">▾</span>
                </summary>
                <div role="group" aria-label="Selezione rapida" className="flex flex-wrap gap-2 pb-2">
                  {QUICK.map(q => (
                    <button key={q.kind} type="button" className={chip} onClick={() => applyQuick(q.kind)} disabled={q.kind === 'author' && !selected}>{q.label}</button>
                  ))}
                </div>
              </details>

              {chosen.length > 0 && (
                <div role="region" aria-label="Azioni di gruppo" className="border-2 border-neutral-900 dark:border-white p-3 space-y-2">
                  <p className="text-sm font-semibold text-neutral-900 dark:text-white">{plural(chosen.length, 'selezionata', 'selezionate')} · {ready.length} di {chosen.length} visionate</p>
                  <p className={hintCls}>Si approvano solo le note di cui hai aperto l'anteprima in questa pagina.</p>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" onClick={approveGroup} disabled={ready.length === 0} className={btnApprove}>Approva {ready.length} visionat{ready.length === 1 ? 'a' : 'e'}</button>
                    {ready.length < chosen.length && <button type="button" onClick={nextToView} className={btn}>Vai alla prossima da visionare</button>}
                    <button type="button" onClick={() => { setBulkError(false); setBulkOpen(true) }} className={btn}>Rifiuta {chosen.length}…</button>
                  </div>
                </div>
              )}
              {Object.keys(scheduled).filter(k => groups[k]).map(gid => (
                <div key={gid} className="-mx-4">
                  <PendingBar label={scheduled[gid].label} seconds={secondsLeft(gid)} fraction={fractionLeft(gid)} onUndo={() => undo(gid)} />
                </div>
              ))}
            </div>

            <ul aria-label="Appunti in attesa" className="flex-1 min-h-0 overflow-y-auto max-h-[60vh] lg:max-h-none">
              {visible.length === 0 && (
                <li className={`px-4 py-6 text-[15px] ${mutedCls}`}>
                  Nessuna nota corrisponde ai filtri. <button type="button" onClick={() => setFilters(DEFAULT_FILTERS)} className={btnLink}>Azzera filtri</button>
                </li>
              )}
              {visible.map(n => {
                const p = pending[n.id]
                const current = n.id === selectedId
                return (
                  <li key={n.id} className={`flex border-b ${ruleCls}`}>
                    <label className="w-11 shrink-0 flex items-center justify-center cursor-pointer">
                      <input type="checkbox" checked={!!checked[n.id]} onChange={() => toggle(n.id)} aria-label={`Seleziona «${n.title}»`} className={checkCls} />
                    </label>
                    <div className="flex-1 min-w-0">
                      <button type="button" aria-current={current ? 'true' : undefined} onClick={() => select(n.id)}
                        className={`w-full text-left pl-1 pr-4 py-3.5 min-h-11 hover:bg-neutral-100 dark:hover:bg-neutral-900 ${current ? 'bg-neutral-100 dark:bg-neutral-900 outline outline-2 outline-offset-[-2px] outline-neutral-900 dark:outline-white' : ''} ${focusRing}`}>
                        <span className="block font-semibold text-neutral-900 dark:text-white">{n.title}</span>
                        <span className={`block text-[13px] ${mutedCls}`}>{n.author?.name ?? n.author?.email ?? '—'} · {ageLabel(n.createdAt, now)} · {formatMoney(n.price, n.currency)}{seen[n.id] ? ' · visionata' : ''}</span>
                      </button>
                      {p && !p.gid && <PendingBar label={p.label} seconds={secondsLeft(n.id)} fraction={fractionLeft(n.id)} onUndo={() => undo(n.id)} />}
                      {p?.gid && <p className="pl-1 pb-3"><Tag kind="wait">In invio con il gruppo</Tag></p>}
                    </div>
                  </li>
                )
              })}
            </ul>
          </div>

          <div ref={detailRef} tabIndex={-1} className="flex flex-col min-w-0 scroll-mt-16 focus:outline-none">
            {selected && (
              <>
                <div className={`px-4 sm:px-6 py-5 border-b ${ruleCls}`}>
                  <a href="#coda-lista" className={`lg:hidden ${btnLink}`}>↑ Torna all'elenco</a>
                  <h2 className="text-2xl text-neutral-900 dark:text-white">{selected.title}</h2>
                  {selected.description && <p className="mt-2 max-w-[72ch] text-[15px]">{selected.description}</p>}
                  <dl className="mt-3 grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1 text-sm">
                    <dt className={mutedCls}>Autore</dt>
                    <dd className="break-words">{selected.author?.name ?? '—'} · {selected.author?.email ?? '—'}</dd>
                    <dt className={mutedCls}>Prezzo</dt>
                    <dd>{formatMoney(selected.price, selected.currency)}</dd>
                    <dt className={mutedCls}>Caricato</dt>
                    <dd>{new Date(selected.createdAt).toLocaleString('it-IT', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Europe/Zurich' })} · {ageLabel(selected.createdAt, now)}</dd>
                    <dt className={mutedCls}>File</dt>
                    <dd>{viewed ? <>PDF · {formatSize(preview.size)} · <a href={preview.url} download={`${selected.title}.pdf`} className="underline underline-offset-4">Scarica il file</a> · <a href={preview.url} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">Apri in una nuova scheda</a></> : 'PDF'}</dd>
                  </dl>
                </div>

                <div className={`mx-4 sm:mx-6 mt-4 border ${ruleCls} bg-neutral-100 dark:bg-neutral-900`}>
                  {viewed ? (
                    <iframe key={preview.url} src={preview.url} title={`Anteprima: ${selected.title}`} className="block w-full h-[70vh] min-h-[420px] bg-white" />
                  ) : preview?.status === 'error' ? (
                    <div className="p-6 space-y-3">
                      <p className={errorCls}>Anteprima non disponibile: {preview.error}</p>
                      <button type="button" onClick={() => loadPreview(selected.id)} className={btn}>Riprova</button>
                    </div>
                  ) : (
                    <p className={`p-6 text-sm ${mutedCls}`}>Caricamento dell'anteprima…</p>
                  )}
                </div>

                <p id="verify-state" className={`mx-4 sm:mx-6 mt-3 px-3 py-2.5 border text-sm font-medium ${viewed ? 'border-ink-acid text-ink-acid dark:border-brand-acid dark:text-brand-acid' : 'border-neutral-400 text-neutral-700 dark:text-neutral-300'}`}>
                  {viewed
                    ? `File visionato alle ${hhmm(preview.at)} · versione ${shortEtag(preview.etag)}. L'approvazione vale solo per questa versione.`
                    : "File non ancora visionato: per approvare l'anteprima deve essere caricata."}
                </p>

                <div className="sticky bottom-0 mt-4 bg-white dark:bg-[#121212] border-t-2 border-neutral-900 dark:border-white px-4 sm:px-6 py-4">
                  {selPending ? (
                    <PendingBar label={selPending.label} seconds={secondsLeft(selKey)} fraction={fractionLeft(selKey)} onUndo={() => undo(selKey)} />
                  ) : (
                    <div className="flex flex-wrap items-start gap-8">
                      <div className="w-full sm:w-auto">
                        <button type="button" onClick={approve} disabled={!viewed} aria-describedby="verify-state" className={`w-full sm:w-auto ${btnApprove}`}>Approva <Kbd>A</Kbd></button>
                      </div>
                      <form onSubmit={reject} className="flex-1 basis-80 min-w-0" noValidate>
                        <label htmlFor="reject-reason" className={labelCls}>Motivo del rifiuto (obbligatorio)</label>
                        <p id="reject-hint" className={hintCls}>Lo vedrà l'autore. Da 3 a 500 caratteri.</p>
                        <div role="group" aria-label="Motivi rapidi" className="flex flex-wrap gap-2 my-2">
                          {QUICK_REASONS.map(r => (
                            <button key={r} type="button" className={chip}
                              onClick={() => { setReasons(x => ({ ...x, [selected.id]: r })); setReasonError(false); reasonRef.current?.focus() }}>{r}</button>
                          ))}
                        </div>
                        <textarea id="reject-reason" ref={reasonRef} rows={2} maxLength={500} aria-describedby={reasonError ? 'reject-hint reject-error' : 'reject-hint'} aria-invalid={reasonError || undefined}
                          value={reason} onChange={e => setReasons(x => ({ ...x, [selected.id]: e.target.value }))} className={`${inputCls} resize-y`} />
                        {reasonError && <p id="reject-error" role="alert" className={`mt-1 ${errorCls}`}>Scrivi un motivo di almeno 3 caratteri.</p>}
                        <div className="mt-2 flex flex-wrap items-center gap-3">
                          <button type="submit" className={btn}>Rifiuta appunto</button>
                          <span className={hintCls}>{reason.length}/500</span>
                        </div>
                      </form>
                    </div>
                  )}
                </div>
                <p className={`hidden sm:block px-4 sm:px-6 pt-3 pb-5 text-[13px] ${mutedCls}`}>
                  <Kbd>J</Kbd> / <Kbd>K</Kbd> successivo / precedente · <Kbd>X</Kbd> seleziona · <Kbd>V</Kbd> anteprima · <Kbd>A</Kbd> approva · <Kbd>R</Kbd> rifiuta · <Kbd>U</Kbd> annulla invio · Se lasci la pagina durante un invio in sospeso, l'azione non parte.
                </p>
              </>
            )}
          </div>
        </div>
      )}
    </>
  )
}
