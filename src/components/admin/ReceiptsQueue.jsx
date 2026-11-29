'use client'
import { useState, useEffect, useRef, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import { AdminHeader, EmptyState, Kbd, Tag, btn, btnApprove, btnLink, hintCls, mutedCls, ruleCls, errorCls, focusRing } from '@/components/admin/parts'
import { useNotice, Notice, InfoDialog, useDelayedCommit, PendingBar, isTyping, COMMIT_DELAY_MS } from '@/components/admin/ui'
import { ageLabel, formatMoney, formatSize, hhmm, mimeFromKey, DEFAULT_FILTERS, pickReceipt, filterQueue, authorCounts } from '@/lib/adminutil.mjs'
import QueueFilters from '@/components/admin/QueueFilters'

const DELAY_S = COMMIT_DELAY_MS / 1000

export default function ReceiptsQueue({ initialPurchases, now }) {
  const router = useRouter()
  const [purchases, setPurchases] = useState(initialPurchases)
  const [selectedId, setSelectedId] = useState(initialPurchases[0]?.id ?? null)
  // anteprima per acquisto: { status: 'loading' | 'ok' | 'error', url, type, key, at, size, error }
  const [previews, setPreviews] = useState({})
  const [helpOpen, setHelpOpen] = useState(false)
  const [filters, setFilters] = useState(DEFAULT_FILTERS)
  const { notice, notify, close } = useNotice()
  const { pending, schedule, cancel, secondsLeft, fractionLeft } = useDelayedCommit()
  const urls = useRef({})
  const detailRef = useRef(null)

  const visible = filterQueue(purchases, filters, now, pickReceipt)
  const visibleIds = visible.map(p => p.id).join(',')
  const authors = authorCounts(purchases, pickReceipt)
  const selected = purchases.find(p => p.id === selectedId) ?? null
  const preview = selected ? previews[selected.id] : undefined
  const sending = purchases.filter(p => pending[p.id]).length
  // sbloccabile solo se la ricevuta visionata è quella attuale dell'acquisto
  const viewed = !!selected?.receiptKey && preview?.status === 'ok' && preview.key === selected.receiptKey

  const dropPreview = useCallback((id) => {
    if (urls.current[id]) { URL.revokeObjectURL(urls.current[id]); delete urls.current[id] }
    setPreviews(p => { const n = { ...p }; delete n[id]; return n })
  }, [])

  // storage/download risponde come allegato opaco: il tipo viene dall'estensione della chiave
  const loadPreview = useCallback(async (p) => {
    if (!p?.receiptKey) return
    setPreviews(x => ({ ...x, [p.id]: { status: 'loading' } }))
    try {
      const type = mimeFromKey(p.receiptKey)
      if (!type) throw new Error('tipo di file non riconosciuto')
      const res = await fetch(`/api/admin/storage/download?key=${encodeURIComponent(p.receiptKey)}`)
      if (!res.ok) throw new Error((await res.json().catch(() => ({})))?.error ?? 'Ricevuta non disponibile')
      const blob = new Blob([await res.blob()], { type })
      const url = URL.createObjectURL(blob)
      if (urls.current[p.id]) URL.revokeObjectURL(urls.current[p.id])
      urls.current[p.id] = url
      setPreviews(x => ({ ...x, [p.id]: { status: 'ok', url, type, key: p.receiptKey, at: new Date(), size: blob.size } }))
    } catch (e) {
      setPreviews(x => ({ ...x, [p.id]: { status: 'error', error: e.message || 'Ricevuta non disponibile' } }))
    }
  }, [])

  useEffect(() => { if (selected?.receiptKey && !previews[selected.id]) loadPreview(selected) }, [selected, previews, loadPreview])
  // se la ricevuta aperta esce dalla coda o dai filtri si passa alla prima visibile
  useEffect(() => { if (!visible.some(p => p.id === selectedId)) setSelectedId(visible[0]?.id ?? null) }, [visibleIds, selectedId])
  useEffect(() => () => { Object.values(urls.current).forEach(u => URL.revokeObjectURL(u)) }, [])

  async function unlock(id, receiptKey) {
    const res = await fetch(`/api/admin/purchases/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ expectedReceiptKey: receiptKey }) }).catch(() => null)
    if (!res) { notify('error', "Rete non disponibile: sblocco non inviato, l'acquisto resta in coda. Riprova."); return }
    if (res.ok) {
      setPurchases(ps => ps.filter(p => p.id !== id))
      dropPreview(id)
      notify('ok', "Accesso sbloccato per l'acquirente.")
      router.refresh()
      return
    }
    const json = await res.json().catch(() => ({}))
    if (res.status === 409) {
      dropPreview(id)
      setPurchases(ps => ps.filter(p => p.id !== id))
      notify('error', 'Acquisto già gestito o ricevuta sostituita: tolto dalla coda. Ricarica per vedere la ricevuta aggiornata.', { label: 'Ricarica', onClick: () => window.location.reload() })
      router.refresh()
    } else {
      notify('error', json.error ?? 'Operazione non riuscita')
    }
  }

  function nextAfter(id) {
    const idx = visible.findIndex(p => p.id === id)
    const free = visible.filter(p => p.id !== id && !pending[p.id])
    return free.find(p => visible.indexOf(p) > idx) ?? free[0] ?? null
  }

  function approve() {
    if (!selected || pending[selected.id] || !viewed) return
    const id = selected.id
    const key = preview.key
    schedule(id, 'Sblocco', () => unlock(id, key))
    notify('ok', `Sblocco tra ${DELAY_S} secondi.`, { label: 'Annulla', onClick: () => undo(id) })
    const nx = nextAfter(id)
    if (nx) setSelectedId(nx.id)
    detailRef.current?.focus({ preventScroll: true })
  }

  function undo(id) {
    if (cancel(id)) notify('ok', "Sblocco annullato: l'acquisto resta in coda.")
  }

  function select(id) {
    setSelectedId(id)
    if (window.matchMedia('(max-width: 1023px)').matches) detailRef.current?.scrollIntoView({ block: 'start' })
  }

  useEffect(() => {
    function onKey(e) {
      if (e.metaKey || e.ctrlKey || e.altKey || isTyping(e) || document.querySelector('dialog[open]')) return
      const k = e.key.toLowerCase()
      if (k === 'j' || k === 'k') {
        e.preventDefault()
        const idx = visible.findIndex(p => p.id === selectedId)
        const nx = visible[Math.min(visible.length - 1, Math.max(0, idx + (k === 'j' ? 1 : -1)))]
        if (nx) setSelectedId(nx.id)
      } else if (k === 'a') { e.preventDefault(); approve() }
      else if (k === 'u') { e.preventDefault(); undo() }
      else if (k === 'v') { if (selected) { e.preventDefault(); loadPreview(selected) } }
      else if (e.key === '?') { e.preventDefault(); setHelpOpen(true) }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const seller = selected?.note?.author?.name ?? selected?.note?.author?.email ?? 'il venditore'
  const samePrice = !!selected?.note && Number(selected.amountPaid) === Number(selected.note.price) && selected.currency === selected.note.currency

  return (
    <>
      <AdminHeader title="Ricevute da verificare">
        <button type="button" onClick={() => setHelpOpen(true)} className={btnLink}>Scorciatoie <Kbd>?</Kbd></button>
      </AdminHeader>
      <Notice notice={notice} onClose={close} />
      <InfoDialog open={helpOpen} onClose={() => setHelpOpen(false)} title="Scorciatoie da tastiera">
        <dl className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-2 text-sm">
          <dt><Kbd>J</Kbd> / <Kbd>K</Kbd></dt><dd>Ricevuta successiva / precedente</dd>
          <dt><Kbd>V</Kbd></dt><dd>Ricarica l'anteprima</dd>
          <dt><Kbd>A</Kbd></dt><dd>Sblocca l'accesso (solo dopo aver visionato la ricevuta)</dd>
          <dt><Kbd>U</Kbd></dt><dd>Annulla l'ultimo sblocco in sospeso</dd>
          <dt><Kbd>?</Kbd></dt><dd>Mostra questo elenco</dd>
        </dl>
        <p className={hintCls}>Le scorciatoie non funzionano mentre scrivi in un campo.</p>
      </InfoDialog>

      {purchases.length === 0 ? (
        <EmptyState>Nessuna ricevuta da verificare. Quando un compratore carica una ricevuta compare qui.</EmptyState>
      ) : (
        <div className="lg:grid lg:grid-cols-[360px_minmax(0,1fr)] lg:items-start">
          <div id="coda-lista" className={`flex flex-col border-b lg:border-b-0 lg:border-r ${ruleCls} lg:sticky lg:top-14 lg:h-[calc(100vh-3.5rem)]`}>
            <QueueFilters id="rf" filters={filters} onChange={setFilters} authors={authors} authorLabel="Acquirente" priceLabel="Importo"
              searchLabel="Cerca per nota, acquirente, venditore o email" shown={visible.length} total={purchases.length} note={sending > 0 ? ` · ${sending} in invio` : ''} />
            <ul aria-label="Ricevute in attesa" className="flex-1 min-h-0 overflow-y-auto max-h-[60vh] lg:max-h-none">
              {visible.length === 0 && (
                <li className={`px-4 py-6 text-[15px] ${mutedCls}`}>
                  Nessuna ricevuta corrisponde ai filtri. <button type="button" onClick={() => setFilters(DEFAULT_FILTERS)} className={btnLink}>Azzera filtri</button>
                </li>
              )}
              {visible.map(p => {
                const pend = pending[p.id]
                const current = p.id === selectedId
                return (
                  <li key={p.id} className={`border-b ${ruleCls}`}>
                    <button type="button" aria-current={current ? 'true' : undefined} onClick={() => select(p.id)}
                      className={`w-full text-left px-4 py-3.5 min-h-11 hover:bg-neutral-100 dark:hover:bg-neutral-900 ${current ? 'bg-neutral-100 dark:bg-neutral-900 outline outline-2 outline-offset-[-2px] outline-neutral-900 dark:outline-white' : ''} ${focusRing}`}>
                      <span className="block font-semibold text-neutral-900 dark:text-white">{p.note?.title ?? '—'}</span>
                      <span className={`block text-[13px] ${mutedCls}`}>{p.user?.name ?? p.user?.email ?? '—'} · {ageLabel(p.purchasedAt, now)} · {formatMoney(p.amountPaid, p.currency)}</span>
                    </button>
                    {pend && <PendingBar label={pend.label} seconds={secondsLeft(p.id)} fraction={fractionLeft(p.id)} onUndo={() => undo(p.id)} />}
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
                  <h2 className="text-2xl text-neutral-900 dark:text-white">{selected.note?.title ?? '—'}</h2>
                  <dl className="mt-3 grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1 text-sm">
                    <dt className={mutedCls}>Acquirente</dt>
                    <dd className="break-words">{selected.user?.name ?? '—'} · {selected.user?.email ? <a href={`mailto:${selected.user.email}`} className="underline underline-offset-4">{selected.user.email}</a> : '—'}</dd>
                    <dt className={mutedCls}>Venditore (riceve il pagamento)</dt>
                    <dd className="break-words">{selected.note?.author?.name ?? '—'} · {selected.note?.author?.email ?? '—'}</dd>
                    <dt className={mutedCls}>Prezzo della nota</dt>
                    <dd>{selected.note ? formatMoney(selected.note.price, selected.note.currency) : '—'}</dd>
                    <dt className={mutedCls}>Importo registrato</dt>
                    <dd>{formatMoney(selected.amountPaid, selected.currency)} {samePrice ? <Tag kind="plain">Uguale al prezzo attuale</Tag> : <Tag kind="late">Prezzo cambiato dopo l'avvio</Tag>}</dd>
                    <dt className={mutedCls}>Acquisto avviato</dt>
                    <dd>{new Date(selected.purchasedAt).toLocaleString('it-IT', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Europe/Zurich' })} · {ageLabel(selected.purchasedAt, now)}</dd>
                    <dt className={mutedCls}>Ricevuta</dt>
                    <dd className="break-all">{selected.receiptKey ? <>{selected.receiptKey.split('/').pop()}{viewed && <> · {formatSize(preview.size)} · <a href={preview.url} download={selected.receiptKey.split('/').pop()} className="underline underline-offset-4">Scarica</a> · <a href={preview.url} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">Apri</a></>}</> : 'nessuna'}</dd>
                  </dl>
                  <p className={`mt-3 max-w-[72ch] ${hintCls}`}>L'importo registrato è copiato dal prezzo della nota quando l'acquisto viene avviato: non prova il pagamento. Controlla sulla ricevuta importo, data e destinatario.</p>
                </div>

                <div className={`mx-4 sm:mx-6 mt-4 border ${ruleCls} bg-neutral-100 dark:bg-neutral-900`}>
                  {!selected.receiptKey ? (
                    <p className="p-6 text-sm">Nessuna ricevuta caricata: non si può sbloccare.</p>
                  ) : viewed && preview.type.startsWith('image/') ? (
                    <img src={preview.url} alt={`Ricevuta di ${selected.user?.name ?? selected.user?.email ?? 'acquirente'} per ${selected.note?.title ?? 'la nota'}`} className="block max-w-full max-h-[70vh] mx-auto bg-white" />
                  ) : viewed ? (
                    <iframe key={preview.url} src={preview.url} title={`Ricevuta: ${selected.note?.title ?? ''}`} className="block w-full h-[70vh] min-h-[420px] bg-white" />
                  ) : preview?.status === 'error' ? (
                    <div className="p-6 space-y-3">
                      <p className={errorCls}>Anteprima non disponibile: {preview.error}</p>
                      <button type="button" onClick={() => loadPreview(selected)} className={btn}>Riprova</button>
                    </div>
                  ) : (
                    <p className={`p-6 text-sm ${mutedCls}`}>Caricamento della ricevuta…</p>
                  )}
                </div>

                <p id="receipt-state" className={`mx-4 sm:mx-6 mt-3 px-3 py-2.5 border text-sm font-medium ${viewed ? 'border-ink-acid text-ink-acid dark:border-brand-acid dark:text-brand-acid' : 'border-neutral-400 text-neutral-700 dark:text-neutral-300'}`}>
                  {!selected.receiptKey
                    ? 'Nessuna ricevuta caricata: non si può sbloccare.'
                    : viewed
                      ? `Ricevuta visionata alle ${hhmm(preview.at)}. Sblocca solo se riporta ${formatMoney(selected.amountPaid, selected.currency)} versati a ${seller}.`
                      : "Ricevuta non ancora visionata: per sbloccare l'anteprima deve essere caricata."}
                </p>

                <div className="sticky bottom-0 mt-4 bg-white dark:bg-[#121212] border-t-2 border-neutral-900 dark:border-white px-4 sm:px-6 py-4">
                  {pending[selected.id] ? (
                    <PendingBar label={pending[selected.id].label} seconds={secondsLeft(selected.id)} fraction={fractionLeft(selected.id)} onUndo={() => undo(selected.id)} />
                  ) : (
                    <div className="flex flex-wrap items-center gap-8">
                      <button type="button" onClick={approve} disabled={!viewed} aria-describedby="receipt-state" className={`w-full sm:w-auto ${btnApprove}`}>Sblocca accesso <Kbd>A</Kbd></button>
                      <p className={`flex-1 basis-64 ${hintCls}`}>
                        Ricevuta non valida? Scrivi al compratore{selected.user?.email ? <>: <a href={`mailto:${selected.user.email}`} className="underline underline-offset-4">{selected.user.email}</a></> : ''}. Rifiutare una ricevuta dalla dashboard non è ancora possibile.
                      </p>
                    </div>
                  )}
                </div>
                <p className={`hidden sm:block px-4 sm:px-6 pt-3 pb-5 text-[13px] ${mutedCls}`}>
                  <Kbd>J</Kbd> / <Kbd>K</Kbd> successiva / precedente · <Kbd>V</Kbd> anteprima · <Kbd>A</Kbd> sblocca · <Kbd>U</Kbd> annulla invio · Se lasci la pagina durante un invio in sospeso, lo sblocco non parte.
                </p>
              </>
            )}
          </div>
        </div>
      )}
    </>
  )
}
