'use client'
import { useState, useEffect, useRef, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import { AdminHeader, EmptyState, Kbd, Tag, btn, btnApprove, btnLink, chip, inputCls, labelCls, hintCls, mutedCls, ruleCls, errorCls, focusRing } from '@/components/admin/parts'
import { useNotice, Notice, InfoDialog, useDelayedCommit, PendingBar, isTyping, COMMIT_DELAY_MS } from '@/components/admin/ui'
import { ageLabel, formatMoney, formatSize, hhmm, plural, mimeFromKey, DEFAULT_FILTERS, pickReceipt, filterQueue, authorCounts, quickSelect, receiptGroupSummary } from '@/lib/adminutil.mjs'
import QueueFilters from '@/components/admin/QueueFilters'
import { REJECT_REASONS } from '@/lib/purchases.mjs'
import { SelectionTools, RowCheck } from '@/components/admin/QueueSelection'

const DELAY_S = COMMIT_DELAY_MS / 1000
const QUICK = [
  { kind: 'all', label: 'Tutte le visibili' },
  { kind: 'none', label: 'Nessuna' },
  { kind: 'invert', label: 'Inverti' },
  { kind: 'old7', label: 'Più vecchie di 7 giorni' },
  { kind: 'author', label: 'Stesso acquirente della ricevuta aperta' },
]

export default function ReceiptsQueue({ initialPurchases, now }) {
  const router = useRouter()
  const [purchases, setPurchases] = useState(initialPurchases)
  const [selectedId, setSelectedId] = useState(initialPurchases[0]?.id ?? null)
  // anteprima per acquisto: { status: 'loading' | 'ok' | 'error', url, type, key, at, size, error }. In memoria resta solo il file della ricevuta aperta.
  const [previews, setPreviews] = useState({})
  // ricevute visionate in questa pagina: id -> { key, at }. Lo sblocco di gruppo usa SOLO queste chiavi.
  const [seen, setSeen] = useState({})
  const [helpOpen, setHelpOpen] = useState(false)
  const [filters, setFilters] = useState(DEFAULT_FILTERS)
  const [checked, setChecked] = useState({})
  // invii di gruppo programmati: gid -> id degli acquisti
  const [groups, setGroups] = useState({})
  // motivo del rifiuto scritto per ogni acquisto (id -> testo)
  const [reasons, setReasons] = useState({})
  const [reasonError, setReasonError] = useState(false)
  const reasonRef = useRef(null)
  const { notice, notify, close } = useNotice()
  const { pending: scheduled, schedule, cancel, secondsLeft, fractionLeft } = useDelayedCommit()
  const urls = useRef({})
  const detailRef = useRef(null)

  // invii in sospeso per acquisto: singoli (chiave = id) e membri di un gruppo (con gid)
  const pending = {}
  for (const [k, v] of Object.entries(scheduled)) {
    if (groups[k]) groups[k].forEach(id => { pending[id] = { ...v, gid: k } })
    else pending[k] = v
  }
  const visible = filterQueue(purchases, filters, now, pickReceipt)
  const visibleIds = visible.map(p => p.id).join(',')
  const authors = authorCounts(purchases, pickReceipt)
  const selected = purchases.find(p => p.id === selectedId) ?? null
  const preview = selected ? previews[selected.id] : undefined
  const sending = purchases.filter(p => pending[p.id]).length
  // sbloccabile solo se la ricevuta visionata è quella attuale dell'acquisto
  const viewed = !!selected?.receiptKey && preview?.status === 'ok' && preview.key === selected.receiptKey
  const isSeen = (p) => !!p.receiptKey && seen[p.id]?.key === p.receiptKey
  // le azioni di gruppo valgono solo per le righe visibili, selezionate e non già in invio
  const chosen = visible.filter(p => checked[p.id] && !pending[p.id])
  const ready = chosen.filter(isSeen)
  const allChecked = visible.length > 0 && visible.every(p => checked[p.id])
  const someChecked = visible.some(p => checked[p.id])
  const bcc = [...new Set(chosen.map(p => p.user?.email).filter(Boolean))]

  const dropPreview = useCallback((id) => {
    if (urls.current[id]) { URL.revokeObjectURL(urls.current[id]); delete urls.current[id] }
    setPreviews(p => { const n = { ...p }; delete n[id]; return n })
    setSeen(s => { const n = { ...s }; delete n[id]; return n })
  }, [])

  // libera il file di una ricevuta non più aperta: la chiave visionata resta in seen
  const releaseBlob = useCallback((id) => {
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
      setSeen(s => { const n = { ...s }; delete n[p.id]; return n })
    }
  }, [])

  useEffect(() => { if (selected?.receiptKey && !previews[selected.id]) loadPreview(selected) }, [selected, previews, loadPreview])
  // visionata = anteprima mostrata per la ricevuta aperta (un caricamento finito dopo il cambio di ricevuta non conta)
  useEffect(() => {
    if (!selected || !viewed) return
    setSeen(s => (s[selected.id]?.key === preview.key ? s : { ...s, [selected.id]: { key: preview.key, at: preview.at } }))
  }, [selected, viewed, preview])
  useEffect(() => { Object.keys(urls.current).forEach(id => { if (id !== selectedId) releaseBlob(id) }) }, [selectedId, releaseBlob])
  // se la ricevuta aperta esce dalla coda o dai filtri si passa alla prima visibile
  useEffect(() => { if (!visible.some(p => p.id === selectedId)) setSelectedId(visible[0]?.id ?? null) }, [visibleIds, selectedId])
  useEffect(() => () => { Object.values(urls.current).forEach(u => URL.revokeObjectURL(u)) }, [])
  useEffect(() => { setReasonError(false) }, [selectedId])

  function removePurchase(id) {
    setPurchases(ps => ps.filter(p => p.id !== id))
    setChecked(c => { const n = { ...c }; delete n[id]; return n })
    dropPreview(id)
  }

  // Esito: 'ok' | 'gone' (409: già gestito o ricevuta sostituita) | 'net' | 'error'. quiet = parte di un gruppo: nessun messaggio singolo.
  // Il server accetta solo PENDING_APPROVAL con la receiptKey attesa: sblocco -> ACTIVE; con reason, rifiuto -> di nuovo "ricevuta richiesta".
  // Un acquisto ACTIVE non torna mai indietro.
  async function unlock(id, receiptKey, quiet = false, reason = null) {
    const body = reason ? { action: 'reject', expectedReceiptKey: receiptKey, reason } : { expectedReceiptKey: receiptKey }
    const res = await fetch(`/api/admin/purchases/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null)
    if (!res) {
      if (!quiet) notify('error', `Rete non disponibile: ${reason ? 'rifiuto' : 'sblocco'} non inviato, l'acquisto resta in coda. Riprova.`)
      return 'net'
    }
    if (res.ok) {
      removePurchase(id)
      if (!quiet) { notify('ok', reason ? "Ricevuta rifiutata: il compratore vede il motivo e può caricarne un'altra." : "Accesso sbloccato per l'acquirente."); router.refresh() }
      return 'ok'
    }
    const json = await res.json().catch(() => ({}))
    if (res.status === 409) {
      removePurchase(id)
      if (!quiet) {
        notify('error', 'Acquisto già gestito o ricevuta sostituita: tolto dalla coda. Ricarica per vedere la ricevuta aggiornata.', { label: 'Ricarica', onClick: () => window.location.reload() })
        router.refresh()
      }
      return 'gone'
    }
    if (!quiet) notify('error', json.error ?? 'Operazione non riuscita')
    return 'error'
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
    if (cancel(id)) notify('ok', "Invio annullato: resta tutto in coda.")
  }

  // Rifiuto con motivo obbligatorio: stessa attesa annullabile dello sblocco, con la chiave della ricevuta visionata
  function reject(e) {
    e?.preventDefault()
    if (!selected || pending[selected.id] || !viewed) return
    const reason = (reasons[selected.id] ?? '').trim()
    if (reason.length < 3) { setReasonError(true); reasonRef.current?.focus(); return }
    setReasonError(false)
    const id = selected.id
    const key = preview.key
    schedule(id, 'Rifiuto', () => unlock(id, key, false, reason))
    notify('ok', `Rifiuto tra ${DELAY_S} secondi.`, { label: 'Annulla', onClick: () => undo(id) })
    const nx = nextAfter(id)
    if (nx) setSelectedId(nx.id)
    detailRef.current?.focus({ preventScroll: true })
  }

  // Le PATCH del gruppo partono una alla volta allo scadere dell'attesa; un solo riepilogo alla fine
  async function runGroup(items) {
    const tally = { ok: 0, gone: 0, net: 0, error: 0 }
    setChecked(c => { const n = { ...c }; for (const it of items) delete n[it.id]; return n })
    for (const it of items) tally[await unlock(it.id, it.key, true)]++
    const s = receiptGroupSummary(tally)
    notify(s.type, s.msg)
    router.refresh()
  }

  // sblocco di gruppo: solo ricevute selezionate E visionate; la chiave di ciascuna è quella visionata, catturata adesso
  function approveGroup() {
    const items = ready.map(p => ({ id: p.id, key: seen[p.id].key }))
    if (!items.length) return
    const gid = `g${Date.now()}`
    const label = `Sblocco di ${plural(items.length, 'acquisto', 'acquisti')}`
    setGroups(g => ({ ...g, [gid]: items.map(i => i.id) }))
    schedule(gid, label, () => runGroup(items))
    notify('ok', `${label} tra ${DELAY_S} secondi.`, { label: 'Annulla', onClick: () => undo(gid) })
  }

  function toggle(id) {
    setChecked(c => ({ ...c, [id]: !c[id] }))
  }

  function toggleAll() {
    setChecked(allChecked ? {} : Object.fromEntries(visible.map(p => [p.id, true])))
  }

  function applyQuick(kind) {
    const ids = quickSelect(kind, visible, checked, now, pickReceipt, selected ? pickReceipt(selected).authorKey : '')
    setChecked(Object.fromEntries(ids.map(i => [i, true])))
  }

  function nextToView() {
    const p = chosen.find(x => !isSeen(x))
    if (p) select(p.id)
  }

  function select(id) {
    setSelectedId(id)
    if (window.matchMedia('(max-width: 1023px)').matches) detailRef.current?.scrollIntoView({ block: 'start' })
  }

  // Scorciatoie: J/K naviga tra le visibili, X seleziona, V ricarica, A sblocca, U annulla, ? elenco. Mai dentro i campi o con un dialogo aperto.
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
      else if (k === 'r') { if (selected && !pending[selected.id]) { e.preventDefault(); reasonRef.current?.focus() } }
      else if (k === 'u') { e.preventDefault(); undo() }
      else if (k === 'x') { if (selectedId) { e.preventDefault(); toggle(selectedId) } }
      else if (k === 'v') { if (selected) { e.preventDefault(); loadPreview(selected) } }
      else if (e.key === '?') { e.preventDefault(); setHelpOpen(true) }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const seller = selected?.note?.author?.name ?? selected?.note?.author?.email ?? 'il venditore'
  const samePrice = !!selected?.note && Number(selected.amountPaid) === Number(selected.note.price) && selected.currency === selected.note.currency
  const selPending = selected ? pending[selected.id] : null
  const selKey = selPending?.gid ?? selected?.id

  return (
    <>
      <AdminHeader title="Ricevute da verificare">
        <button type="button" onClick={() => setHelpOpen(true)} className={btnLink}>Scorciatoie <Kbd>?</Kbd></button>
      </AdminHeader>
      <Notice notice={notice} onClose={close} />
      <InfoDialog open={helpOpen} onClose={() => setHelpOpen(false)} title="Scorciatoie da tastiera">
        <dl className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-2 text-sm">
          <dt><Kbd>J</Kbd> / <Kbd>K</Kbd></dt><dd>Ricevuta successiva / precedente tra quelle visibili</dd>
          <dt><Kbd>X</Kbd></dt><dd>Seleziona o deseleziona la ricevuta aperta</dd>
          <dt><Kbd>V</Kbd></dt><dd>Ricarica l'anteprima</dd>
          <dt><Kbd>A</Kbd></dt><dd>Sblocca l'accesso (solo dopo aver visionato la ricevuta)</dd>
          <dt><Kbd>R</Kbd></dt><dd>Scrivi il motivo del rifiuto (si invia con «Rifiuta ricevuta»)</dd>
          <dt><Kbd>U</Kbd></dt><dd>Annulla l'ultimo invio in sospeso (anche di gruppo)</dd>
          <dt><Kbd>?</Kbd></dt><dd>Mostra questo elenco</dd>
        </dl>
        <p className={hintCls}>Le scorciatoie non funzionano mentre scrivi in un campo o nella ricerca.</p>
      </InfoDialog>

      {purchases.length === 0 ? (
        <EmptyState>Nessuna ricevuta da verificare. Quando un compratore carica una ricevuta compare qui.</EmptyState>
      ) : (
        <div className="lg:grid lg:grid-cols-[360px_minmax(0,1fr)] lg:items-start">
          <div id="coda-lista" className={`flex flex-col border-b lg:border-b-0 lg:border-r ${ruleCls} lg:sticky lg:top-14 lg:h-[calc(100vh-3.5rem)]`}>
            <QueueFilters id="rf" filters={filters} onChange={setFilters} authors={authors} authorLabel="Acquirente" priceLabel="Importo"
              searchLabel="Cerca per nota, acquirente, venditore o email" shown={visible.length} total={purchases.length} note={sending > 0 ? ` · ${sending} in invio` : ''} />

            <div className={`shrink-0 px-4 py-2 border-b ${ruleCls} space-y-2`}>
              <SelectionTools allChecked={allChecked} someChecked={someChecked} onToggleAll={toggleAll} disabled={visible.length === 0}
                quick={QUICK} onQuick={applyQuick} quickDisabled={k => k === 'author' && !selected} />

              {chosen.length > 0 && (
                <div role="region" aria-label="Azioni di gruppo" className="border-2 border-neutral-900 dark:border-white p-3 space-y-2">
                  <p className="text-sm font-semibold text-neutral-900 dark:text-white">{plural(chosen.length, 'selezionata', 'selezionate')} · {ready.length} di {chosen.length} visionate</p>
                  <p className={hintCls}>Si sbloccano solo le ricevute di cui hai aperto l'anteprima in questa pagina. Controlla importo e destinatario su ognuna.</p>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" onClick={approveGroup} disabled={ready.length === 0} className={btnApprove}>Sblocca {ready.length} visionat{ready.length === 1 ? 'a' : 'e'}</button>
                    {ready.length < chosen.length && <button type="button" onClick={nextToView} className={btn}>Vai alla prossima da visionare</button>}
                    {bcc.length > 0 && <a href={`mailto:?bcc=${bcc.map(encodeURIComponent).join(',')}`} className={btn}>Scrivi {bcc.length === 1 ? "all'acquirente" : `ai ${bcc.length} acquirenti`}</a>}
                  </div>
                </div>
              )}
              {Object.keys(scheduled).filter(k => groups[k]).map(gid => (
                <div key={gid} className="-mx-4">
                  <PendingBar label={scheduled[gid].label} seconds={secondsLeft(gid)} fraction={fractionLeft(gid)} onUndo={() => undo(gid)} />
                </div>
              ))}
            </div>

            <ul aria-label="Ricevute in attesa" className="flex-1 min-h-0 overflow-y-auto max-h-[60vh] lg:max-h-none">
              {visible.length === 0 && (
                <li className={`px-4 py-6 text-[15px] ${mutedCls}`}>
                  Nessuna ricevuta corrisponde ai filtri. <button type="button" onClick={() => setFilters(DEFAULT_FILTERS)} className={btnLink}>Azzera filtri</button>
                </li>
              )}
              {visible.map(p => {
                const pend = pending[p.id]
                const current = p.id === selectedId
                const label = `${p.note?.title ?? 'nota'} di ${p.user?.name ?? p.user?.email ?? 'acquirente'}`
                return (
                  <li key={p.id} className={`flex border-b ${ruleCls}`}>
                    <RowCheck checked={!!checked[p.id]} onChange={() => toggle(p.id)} label={`Seleziona «${label}»`} />
                    <div className="flex-1 min-w-0">
                      <button type="button" aria-current={current ? 'true' : undefined} onClick={() => select(p.id)}
                        className={`w-full text-left pl-1 pr-4 py-3.5 min-h-11 hover:bg-neutral-100 dark:hover:bg-neutral-900 ${current ? 'bg-neutral-100 dark:bg-neutral-900 outline outline-2 outline-offset-[-2px] outline-neutral-900 dark:outline-white' : ''} ${focusRing}`}>
                        <span className="block font-semibold text-neutral-900 dark:text-white">{p.note?.title ?? '—'}</span>
                        <span className={`block text-[13px] ${mutedCls}`}>{p.user?.name ?? p.user?.email ?? '—'} · {ageLabel(p.purchasedAt, now)} · {formatMoney(p.amountPaid, p.currency)}{isSeen(p) ? ' · visionata' : ''}</span>
                      </button>
                      {pend && !pend.gid && <PendingBar label={pend.label} seconds={secondsLeft(p.id)} fraction={fractionLeft(p.id)} onUndo={() => undo(p.id)} />}
                      {pend?.gid && <p className="pl-1 pb-3"><Tag kind="wait">In invio con il gruppo</Tag></p>}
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
                    {selected.rejectReason && (
                      <>
                        <dt className={mutedCls}>Ricevuta precedente</dt>
                        <dd className="break-words">Rifiutata{selected.rejectedAt ? ` il ${new Date(selected.rejectedAt).toLocaleDateString('it-IT', { timeZone: 'Europe/Zurich' })}` : ''}: {selected.rejectReason}</dd>
                      </>
                    )}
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
                  {selPending ? (
                    <PendingBar label={selPending.label} seconds={secondsLeft(selKey)} fraction={fractionLeft(selKey)} onUndo={() => undo(selKey)} />
                  ) : (
                    <div className="flex flex-wrap items-start gap-8">
                      <div className="w-full sm:w-auto">
                        <button type="button" onClick={approve} disabled={!viewed} aria-describedby="receipt-state" className={`w-full sm:w-auto ${btnApprove}`}>Sblocca accesso <Kbd>A</Kbd></button>
                      </div>
                      <form onSubmit={reject} className="flex-1 basis-80 min-w-0" noValidate>
                        <label htmlFor="receipt-reason" className={labelCls}>Motivo del rifiuto (obbligatorio)</label>
                        <p id="receipt-reason-hint" className={hintCls}>Lo vedrà il compratore nella sua area personale, con la possibilità di caricare un'altra ricevuta. Da 3 a 300 caratteri.</p>
                        <div role="group" aria-label="Motivi rapidi" className="flex flex-wrap gap-2 my-2">
                          {REJECT_REASONS.map(r => (
                            <button key={r} type="button" className={chip}
                              onClick={() => { setReasons(x => ({ ...x, [selected.id]: r })); setReasonError(false); reasonRef.current?.focus() }}>{r}</button>
                          ))}
                        </div>
                        <textarea id="receipt-reason" ref={reasonRef} rows={2} maxLength={300} aria-describedby={reasonError ? 'receipt-reason-hint receipt-reason-error' : 'receipt-reason-hint'} aria-invalid={reasonError || undefined}
                          value={reasons[selected.id] ?? ''} onChange={e => setReasons(x => ({ ...x, [selected.id]: e.target.value }))} className={`${inputCls} resize-y`} />
                        {reasonError && <p id="receipt-reason-error" role="alert" className={`mt-1 ${errorCls}`}>Scrivi un motivo di almeno 3 caratteri.</p>}
                        <div className="mt-2 flex flex-wrap items-center gap-3">
                          <button type="submit" disabled={!viewed} className={btn}>Rifiuta ricevuta</button>
                          <span className={hintCls}>{(reasons[selected.id] ?? '').length}/300{viewed ? '' : ' · si attiva dopo aver visionato la ricevuta'}</span>
                        </div>
                      </form>
                    </div>
                  )}
                </div>
                <p className={`hidden sm:block px-4 sm:px-6 pt-3 pb-5 text-[13px] ${mutedCls}`}>
                  <Kbd>J</Kbd> / <Kbd>K</Kbd> successiva / precedente · <Kbd>X</Kbd> seleziona · <Kbd>V</Kbd> anteprima · <Kbd>A</Kbd> sblocca · <Kbd>R</Kbd> motivo del rifiuto · <Kbd>U</Kbd> annulla invio · Se lasci la pagina durante un invio in sospeso, lo sblocco o il rifiuto non parte.
                </p>
              </>
            )}
          </div>
        </div>
      )}
    </>
  )
}
