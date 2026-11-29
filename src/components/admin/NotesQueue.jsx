'use client'
import { useState, useEffect, useRef, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import { AdminHeader, EmptyState, Kbd, btn, btnApprove, btnLink, chip, inputCls, labelCls, hintCls, mutedCls, ruleCls, errorCls, focusRing } from '@/components/admin/parts'
import { useNotice, Notice, InfoDialog, useDelayedCommit, PendingBar, isTyping, COMMIT_DELAY_MS } from '@/components/admin/ui'
import { ageLabel, formatMoney, formatSize, shortEtag, hhmm } from '@/lib/adminutil.mjs'

const QUICK_REASONS = ['PDF illeggibile', 'Contenuto protetto da diritti', 'Duplicato', 'Non pertinente']
const DELAY_S = COMMIT_DELAY_MS / 1000

export default function NotesQueue({ initialNotes, now }) {
  const router = useRouter()
  const [notes, setNotes] = useState(initialNotes)
  const [selectedId, setSelectedId] = useState(initialNotes[0]?.id ?? null)
  // anteprima per nota: { status: 'loading' | 'ok' | 'error', url, etag, at, size, error }
  const [previews, setPreviews] = useState({})
  const [reasons, setReasons] = useState({})
  const [reasonError, setReasonError] = useState(false)
  const [helpOpen, setHelpOpen] = useState(false)
  const { notice, notify, close } = useNotice()
  const { pending, schedule, cancel, secondsLeft, fractionLeft } = useDelayedCommit()
  const urls = useRef({})
  const reasonRef = useRef(null)
  const detailRef = useRef(null)

  const selected = notes.find(n => n.id === selectedId) ?? null
  const preview = selected ? previews[selected.id] : undefined
  const sending = notes.filter(n => pending[n.id]).length
  const reason = selected ? (reasons[selected.id] ?? '') : ''

  const dropPreview = useCallback((id) => {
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
      setPreviews(p => ({ ...p, [id]: { status: 'ok', url, etag, at: new Date(), size: blob.size } }))
    } catch (e) {
      setPreviews(p => ({ ...p, [id]: { status: 'error', error: e.message || 'File non disponibile' } }))
    }
  }, [])

  // l'anteprima si carica da sola quando si seleziona una nota
  useEffect(() => { if (selectedId && !previews[selectedId]) loadPreview(selectedId) }, [selectedId, previews, loadPreview])
  // se la nota selezionata esce dalla coda si passa alla prima rimasta
  useEffect(() => { if (selectedId && !notes.some(n => n.id === selectedId)) setSelectedId(notes[0]?.id ?? null) }, [notes, selectedId])
  useEffect(() => () => { Object.values(urls.current).forEach(u => URL.revokeObjectURL(u)) }, [])

  function removeNote(id) {
    setNotes(ns => ns.filter(n => n.id !== id))
    dropPreview(id)
  }

  async function moderate(id, action, reasonText, etag) {
    const res = await fetch(`/api/admin/notes/${id}/moderate`, {
      method:  'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify({ action, expectedEtag: etag, ...(action === 'reject' ? { reason: reasonText } : {}) }),
    }).catch(() => null)
    if (!res) { notify('error', 'Rete non disponibile: azione non inviata, la nota resta in coda. Riprova.'); return }
    if (res.ok) {
      removeNote(id)
      notify('ok', action === 'approve' ? 'Appunto approvato.' : "Appunto rifiutato: l'autore vedrà il motivo.")
      router.refresh()
      return
    }
    const json = await res.json().catch(() => ({}))
    // 409 ha tre cause: solo "Nota già moderata" toglie la riga; file cambiato o assente richiede una nuova visione
    if (res.status === 409 && json.error === 'Nota già moderata') {
      removeNote(id)
      notify('error', 'Già moderata da un altro admin: la nota è stata tolta dalla coda.')
      router.refresh()
    } else if (res.status === 409) {
      dropPreview(id)
      setSelectedId(id)
      notify('error', `${json.error ?? 'Il file è cambiato'}. Anteprima ricaricata: rivedi il file prima di approvare.`)
    } else {
      notify('error', json.error ?? 'Operazione non riuscita')
    }
  }

  function nextAfter(id) {
    const idx = notes.findIndex(n => n.id === id)
    const free = notes.filter(n => n.id !== id && !pending[n.id])
    return free.find(n => notes.indexOf(n) > idx) ?? free[0] ?? null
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
    if (cancel(id)) notify('ok', 'Invio annullato: la nota resta in coda.')
  }

  function select(id) {
    setSelectedId(id)
    setReasonError(false)
    if (window.matchMedia('(max-width: 1023px)').matches) detailRef.current?.scrollIntoView({ block: 'start' })
  }

  // Scorciatoie: J/K naviga, V ricarica, A approva, R motivo, U annulla, ? elenco. Mai dentro i campi o con un dialogo aperto.
  useEffect(() => {
    function onKey(e) {
      if (e.metaKey || e.ctrlKey || e.altKey || isTyping(e) || document.querySelector('dialog[open]')) return
      const k = e.key.toLowerCase()
      if (k === 'j' || k === 'k') {
        e.preventDefault()
        const idx = notes.findIndex(n => n.id === selectedId)
        const nx = notes[Math.min(notes.length - 1, Math.max(0, idx + (k === 'j' ? 1 : -1)))]
        if (nx) setSelectedId(nx.id)
      } else if (k === 'a') { e.preventDefault(); approve() }
      else if (k === 'r') { e.preventDefault(); reasonRef.current?.focus() }
      else if (k === 'u') { e.preventDefault(); undo() }
      else if (k === 'v') { if (selectedId) { e.preventDefault(); loadPreview(selectedId) } }
      else if (e.key === '?') { e.preventDefault(); setHelpOpen(true) }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const viewed = preview?.status === 'ok'

  return (
    <>
      <AdminHeader title="Appunti da moderare">
        <span>Dal più vecchio</span>
        <button type="button" onClick={() => setHelpOpen(true)} className={btnLink}>Scorciatoie <Kbd>?</Kbd></button>
      </AdminHeader>
      <Notice notice={notice} onClose={close} />
      <InfoDialog open={helpOpen} onClose={() => setHelpOpen(false)} title="Scorciatoie da tastiera">
        <dl className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-2 text-sm">
          <dt><Kbd>J</Kbd> / <Kbd>K</Kbd></dt><dd>Nota successiva / precedente</dd>
          <dt><Kbd>V</Kbd></dt><dd>Ricarica l'anteprima</dd>
          <dt><Kbd>A</Kbd></dt><dd>Approva (solo dopo aver visionato il file)</dd>
          <dt><Kbd>R</Kbd></dt><dd>Scrivi il motivo del rifiuto</dd>
          <dt><Kbd>U</Kbd></dt><dd>Annulla l'ultimo invio in sospeso</dd>
          <dt><Kbd>?</Kbd></dt><dd>Mostra questo elenco</dd>
        </dl>
        <p className={hintCls}>Le scorciatoie non funzionano mentre scrivi in un campo.</p>
      </InfoDialog>

      {notes.length === 0 ? (
        <EmptyState>Nessun appunto da moderare. I nuovi caricamenti compaiono qui.</EmptyState>
      ) : (
        <div className="lg:grid lg:grid-cols-[360px_minmax(0,1fr)]">
          <div id="coda-lista" className={`border-b lg:border-b-0 lg:border-r ${ruleCls}`}>
            <p role="status" className={`px-4 py-2 border-b ${ruleCls} text-[13px] ${mutedCls}`}>
              {notes.length - sending} in attesa{sending > 0 ? ` · ${sending} in invio` : ''}
            </p>
            <ul aria-label="Appunti in attesa">
              {notes.map(n => {
                const p = pending[n.id]
                const current = n.id === selectedId
                return (
                  <li key={n.id} className={`border-b ${ruleCls}`}>
                    <button type="button" aria-current={current ? 'true' : undefined} onClick={() => select(n.id)}
                      className={`w-full text-left px-4 py-3.5 min-h-11 hover:bg-neutral-100 dark:hover:bg-neutral-900 ${current ? 'bg-neutral-100 dark:bg-neutral-900 outline outline-2 outline-offset-[-2px] outline-neutral-900 dark:outline-white' : ''} ${focusRing}`}>
                      <span className="block font-semibold text-neutral-900 dark:text-white">{n.title}</span>
                      <span className={`block text-[13px] ${mutedCls}`}>{n.author?.name ?? n.author?.email ?? '—'} · {ageLabel(n.createdAt, now)} · {formatMoney(n.price, n.currency)}</span>
                    </button>
                    {p && <PendingBar label={p.label} seconds={secondsLeft(n.id)} fraction={fractionLeft(n.id)} onUndo={() => undo(n.id)} />}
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
                  {pending[selected.id] ? (
                    <PendingBar label={pending[selected.id].label} seconds={secondsLeft(selected.id)} fraction={fractionLeft(selected.id)} onUndo={() => undo(selected.id)} />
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
                  <Kbd>J</Kbd> / <Kbd>K</Kbd> successivo / precedente · <Kbd>V</Kbd> anteprima · <Kbd>A</Kbd> approva · <Kbd>R</Kbd> rifiuta · <Kbd>U</Kbd> annulla invio · Se lasci la pagina durante un invio in sospeso, l'azione non parte.
                </p>
              </>
            )}
          </div>
        </div>
      )}
    </>
  )
}
