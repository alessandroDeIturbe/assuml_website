'use client'
import { useState } from 'react'
import { AdminHeader, SectionTitle, Tag, btn, btnPrimary, btnApprove, btnLink, hintCls, mutedCls, ruleCls, inputCls, labelCls } from '@/components/admin/parts'
import { useNotice, Notice, sendJson } from '@/components/admin/ui'
import { formatChf } from '@/lib/collections.mjs'
import { STATUS_IT, payReference } from '@/lib/shop.mjs'

const when = (iso) => new Date(iso).toLocaleString('it-IT', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Zurich' })
const DAY = 86400000
const GROUPS = [
  ['RECEIPT_SUBMITTED', 'Ricevute da verificare', 'Apri la ricevuta, controlla importo e causale, poi conferma. «Ricevuta non valida» rimanda l\'ordine a «Da pagare» con il tuo motivo.'],
  ['PAID', 'Da consegnare', 'Pagati: segna «Ritirato» quando la persona passa al Conservatorio.'],
  ['PENDING_PAYMENT', 'In attesa di pagamento', 'Gli ordini con carta non pagati si annullano da soli entro un\'ora (serve il webhook di Stripe). Quelli con ricevuta si annullano a mano, con un motivo.'],
  ['CLOSED', 'Chiusi di recente', ''],
]
const TAG = { RECEIPT_SUBMITTED: 'wait', PAID: 'ok', PENDING_PAYMENT: 'plain', PICKED_UP: 'plain', CANCELLED: 'late' }

// Coda degli ordini dello shop. Il server accetta solo le transizioni ammesse (src/lib/shop.mjs): un ordine pagato non torna indietro.
export default function OrdersQueue({ initialOrders, now }) {
  const [orders, setOrders] = useState(initialOrders)
  const [seen, setSeen] = useState({})          // id -> receiptKey aperta da questo admin
  const [reason, setReason] = useState({})      // id -> motivo scritto
  const [busy, setBusy] = useState(null)
  const { notice, notify, close } = useNotice()

  // anteprima same-origin dello storage (rotta admin esistente): il tipo viene dall'estensione della chiave
  async function openReceipt(o) {
    const w = window.open('', '_blank')
    try {
      const res = await fetch(`/api/admin/storage/download?key=${encodeURIComponent(o.receiptKey)}`)
      if (!res.ok) throw new Error((await res.json().catch(() => ({})))?.error ?? `Errore ${res.status}`)
      const ext = o.receiptKey.split('.').pop()
      const type = { pdf: 'application/pdf', jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' }[ext] ?? 'application/octet-stream'
      const url = URL.createObjectURL(new Blob([await res.blob()], { type }))
      if (w) w.location.href = url
      setTimeout(() => URL.revokeObjectURL(url), 60000)
      setSeen(x => ({ ...x, [o.id]: o.receiptKey }))
    } catch (err) {
      w?.close()
      notify('error', `Ricevuta non aperta: ${err.message}`)
    }
  }

  async function act(o, action) {
    const body = { action }
    if (action === 'confirm' || action === 'reject') body.expectedReceiptKey = o.receiptKey
    if (action === 'reject' || action === 'cancel') body.reason = (reason[o.id] ?? '').trim()
    setBusy(o.id)
    const r = await sendJson(`/api/admin/shop/orders/${o.id}`, 'PATCH', body)
    setBusy(null)
    if (!r.ok) { notify('error', r.error); return }
    setOrders(list => list.map(x => (x.id === o.id ? { ...x, status: r.data.status, note: action === 'reject' ? body.reason : x.note, cancelReason: action === 'cancel' ? body.reason : x.cancelReason } : x)))
    notify('ok', { confirm: 'Pagamento confermato: l\'ordine è da consegnare.', reject: 'Ricevuta rifiutata: chi ha ordinato vede il motivo.', pickup: 'Segnato come ritirato.', cancel: 'Ordine annullato: i pezzi tornano disponibili.' }[action])
  }

  const groupOf = (o) => (o.status === 'PICKED_UP' || o.status === 'CANCELLED' ? 'CLOSED' : o.status)
  const pendingReceipts = orders.filter(o => o.status === 'RECEIPT_SUBMITTED').length

  // funzione e non componente: un componente definito qui dentro si rimonterebbe a ogni tasto e il campo perderebbe il focus
  function card(o) {
    const viewed = !!o.receiptKey && seen[o.id] === o.receiptKey
    const old = now - new Date(o.createdAt).getTime() > 7 * DAY
    const needsReason = o.status === 'RECEIPT_SUBMITTED' || o.status === 'PENDING_PAYMENT'
    return (
      <li key={o.id} className={`py-4 border-b ${ruleCls} space-y-2`}>
        <p className="font-semibold text-neutral-900 dark:text-white break-words">
          {payReference(o.id)} · {formatChf(o.totalCents)} <Tag kind={TAG[o.status]}>{STATUS_IT[o.status]}</Tag>{old && o.status === 'PENDING_PAYMENT' && <> <Tag kind="late">più di 7 giorni</Tag></>}
        </p>
        <p className={`text-[13px] break-words ${mutedCls}`}>{o.user?.name ?? '—'} · {o.user?.email} · {when(o.createdAt)} · {o.method === 'STRIPE' ? 'carta (Stripe)' : 'TWINT o bonifico'}</p>
        <ul className="text-[15px] text-neutral-900 dark:text-white">
          {o.lines.map((l, i) => <li key={i}>{l.qty} × {l.name}{l.variant ? ` (${l.variant})` : ''} · {formatChf(l.unitCents)}</li>)}
        </ul>
        {o.note && o.status === 'PENDING_PAYMENT' && <p className={hintCls}>Ricevuta rifiutata: {o.note}</p>}
        {o.cancelReason && o.status === 'CANCELLED' && <p className={hintCls}>Annullato: {o.cancelReason}</p>}
        <div className="flex flex-wrap items-end gap-2">
          {o.status === 'RECEIPT_SUBMITTED' && o.receiptKey && (
            <>
              <button type="button" onClick={() => openReceipt(o)} className={btn}>Apri la ricevuta<span className="sr-only"> di {payReference(o.id)}</span></button>
              <button type="button" disabled={!viewed || busy === o.id} onClick={() => act(o, 'confirm')} className={btnApprove}>Conferma pagamento</button>
            </>
          )}
          {o.status === 'PAID' && <button type="button" disabled={busy === o.id} onClick={() => act(o, 'pickup')} className={btnPrimary}>Ritirato</button>}
        </div>
        {o.status === 'RECEIPT_SUBMITTED' && !viewed && <p className={hintCls}>«Conferma pagamento» si attiva dopo aver aperto la ricevuta.</p>}
        {needsReason && (
          <div className="flex flex-wrap items-end gap-2">
            <div className="min-w-0 flex-1 basis-60 space-y-1">
              <label htmlFor={`or-r-${o.id}`} className={labelCls}>Motivo (lo vede chi ha ordinato)</label>
              <input id={`or-r-${o.id}`} className={inputCls} maxLength={300} value={reason[o.id] ?? ''} onChange={e => setReason(x => ({ ...x, [o.id]: e.target.value }))} />
            </div>
            {o.status === 'RECEIPT_SUBMITTED' && <button type="button" disabled={busy === o.id} onClick={() => act(o, 'reject')} className={btn}>Ricevuta non valida</button>}
            <button type="button" disabled={busy === o.id} onClick={() => act(o, 'cancel')} className={btn}>Annulla ordine</button>
          </div>
        )}
      </li>
    )
  }

  return (
    <>
      <AdminHeader title="Ordini shop">
        <a href="/shop" target="_blank" rel="noopener noreferrer" className={btnLink}>Vedi lo shop ↗</a>
      </AdminHeader>
      <Notice notice={notice} onClose={close} />
      <div className="px-4 sm:px-8 py-8 space-y-10 max-w-4xl">
        <p className={hintCls}>{pendingReceipts ? `${pendingReceipts} ricevute da verificare.` : 'Nessuna ricevuta da verificare.'} Gli importi sono quelli calcolati dal sito: controlla che la ricevuta corrisponda.</p>
        {GROUPS.map(([g, title, help]) => {
          const list = orders.filter(o => groupOf(o) === g)
          return (
            <section key={g} aria-labelledby={`or-${g}`}>
              <SectionTitle id={`or-${g}`}>{title} ({list.length})</SectionTitle>
              {help && <p className={`mb-2 ${hintCls}`}>{help}</p>}
              {list.length === 0 ? <p className="text-[15px] text-neutral-900 dark:text-white">Nessun ordine.</p> : (
                <ul className={`border-t ${ruleCls}`}>{list.map(card)}</ul>
              )}
            </section>
          )
        })}
      </div>
    </>
  )
}
