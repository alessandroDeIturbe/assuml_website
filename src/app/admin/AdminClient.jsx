'use client'
import { useState, useEffect, useCallback, useRef } from 'react'
import { consoleLink } from '@/lib/consolelink'

const STATUS_LABEL = {
  PENDING_APPROVAL: { label: 'In revisione', color: '#00CFCF' },
  APPROVED:         { label: 'Approvato',    color: '#AAFF00' },
  REJECTED:         { label: 'Rifiutato',    color: '#FF4D4D' },
}

// Dialogo di conferma nativo (<dialog>): focus trap e Esc gestiti dal browser
function ConfirmDialog({ confirm, onClose }) {
  const ref = useRef(null)
  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (confirm && !d.open) d.showModal()
    if (!confirm && d.open) d.close()
  }, [confirm])
  return (
    <dialog ref={ref} onClose={onClose} aria-labelledby="confirm-title"
      className="p-0 border-2 border-neutral-900 dark:border-white bg-white dark:bg-[#121212] text-neutral-900 dark:text-white w-[calc(100%-2rem)] max-w-md backdrop:bg-black/60">
      {confirm && (
        <div className="p-6 space-y-4">
          <h2 id="confirm-title" className="text-xl">{confirm.title}</h2>
          <p className="text-sm">{confirm.message}</p>
          <div className="flex justify-end gap-3">
            <button type="button" autoFocus onClick={onClose}
              className="min-h-11 px-5 inline-flex items-center border-2 border-neutral-900 dark:border-white text-sm font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FF4D4D] focus-visible:outline-offset-2">Annulla</button>
            <button type="button" onClick={() => { confirm.onConfirm(); onClose() }}
              className="min-h-11 px-5 inline-flex items-center bg-[#FF4D4D] text-neutral-900 text-sm font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FF4D4D] focus-visible:outline-offset-2">{confirm.confirmLabel ?? 'Rimuovi'}</button>
          </div>
        </div>
      )}
    </dialog>
  )
}

export default function AdminClient({ initialNotes, initialAnnouncements, initialPurchases, initialEvents = [], initialConvenzioni = [], initialCommittee = [] }) {
  const [notes,         setNotes]         = useState(initialNotes)
  const [announcements, setAnnouncements] = useState(initialAnnouncements ?? [])
  const [purchases,     setPurchases]     = useState(initialPurchases ?? [])
  const [events,        setEvents]        = useState(initialEvents)
  const [convenzioni,   setConvenzioni]   = useState(initialConvenzioni)
  const [committee,     setCommittee]     = useState(initialCommittee)

  // Notifiche non bloccanti (sostituiscono alert)
  const [notice, setNotice] = useState({ type: null, msg: '', action: null })
  const noticeTimer = useRef(null)
  function notify(type, msg, action = null) {
    setNotice({ type, msg, action })
    clearTimeout(noticeTimer.current)
    noticeTimer.current = setTimeout(() => setNotice({ type: null, msg: '', action: null }), action ? 8000 : 6000)
  }

  // Conferma prima di azioni distruttive
  const [confirm, setConfirm] = useState(null)
  function askConfirm(c) { setConfirm(c) }

  // Comitato form
  const [cmName,   setCmName]   = useState('')
  const [cmRole,   setCmRole]   = useState('')
  const [cmEmail,  setCmEmail]  = useState('')
  const [cmOrder,  setCmOrder]  = useState(0)
  const [cmStatus, setCmStatus] = useState(null)
  const [cmEdit,   setCmEdit]   = useState(null)  // { id, name, role, email, order } | null

  // Evento form
  const [evTitle, setEvTitle]   = useState('')
  const [evTipo,  setEvTipo]    = useState('Evento')
  const [evLuogo, setEvLuogo]   = useState('')
  const [evDate,  setEvDate]    = useState('')
  const [evDesc,  setEvDesc]    = useState('')
  const [evStatus, setEvStatus] = useState(null)

  // Convenzione form
  const [cvTitle,  setCvTitle]  = useState('')
  const [cvSub,    setCvSub]    = useState('')
  const [cvStatus, setCvStatus] = useState(null)

  async function addEvent(e) {
    e.preventDefault()
    setEvStatus('loading')
    const res = await fetch('/api/admin/events', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: evTitle, tipo: evTipo, luogo: evLuogo, date: evDate, description: evDesc }),
    })
    if (res.ok) {
      const item = await res.json()
      setEvents(ev => [item, ...ev])
      setEvTitle(''); setEvLuogo(''); setEvDate(''); setEvDesc('')
      setEvStatus('ok'); setTimeout(() => setEvStatus(null), 2000); notify('ok', 'Evento aggiunto.')
    } else { setEvStatus('error') }
  }

  async function deleteEvent(id) {
    const res = await fetch(`/api/admin/events/${id}`, { method: 'DELETE' }).catch(() => null)
    if (!res) { notify('error', 'Rete non disponibile: riprova.'); return }
    if (!res.ok) { notify('error', 'Non rimosso: il server ha risposto con un errore. Riprova.'); return }
    setEvents(ev => ev.filter(e => e.id !== id))
    notify('ok', 'Elemento rimosso.')
  }

  async function addConvenzione(e) {
    e.preventDefault()
    setCvStatus('loading')
    const res = await fetch('/api/admin/convenzioni', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: cvTitle, subtitle: cvSub }),
    })
    if (res.ok) {
      const item = await res.json()
      setConvenzioni(c => [item, ...c])
      setCvTitle(''); setCvSub('')
      setCvStatus('ok'); setTimeout(() => setCvStatus(null), 2000); notify('ok', 'Convenzione aggiunta.')
    } else { setCvStatus('error') }
  }

  async function deleteConvenzione(id) {
    const res = await fetch(`/api/admin/convenzioni/${id}`, { method: 'DELETE' }).catch(() => null)
    if (!res) { notify('error', 'Rete non disponibile: riprova.'); return }
    if (!res.ok) { notify('error', 'Non rimosso: il server ha risposto con un errore. Riprova.'); return }
    setConvenzioni(c => c.filter(x => x.id !== id))
    notify('ok', 'Elemento rimosso.')
  }
  const [annTitle,  setAnnTitle]  = useState('')
  const [annBody,   setAnnBody]   = useState('')
  const [annStatus, setAnnStatus] = useState(null)

  // ── Moderazione appunti ───────────────────────────────────────────────
  // ETag del file visionato per nota: l'approvazione vale solo per quel contenuto
  const [seenEtag, setSeenEtag] = useState({})
  async function viewNote(noteId) {
    setSeenEtag(s => ({ ...s, [noteId]: null }))
    // Aprire immediatamente nel gesto dell'utente, prima delle operazioni asincrone.
    const popup = window.open('', '_blank')
    if (!popup) { notify('error', 'Popup bloccato: consenti i popup per questo sito e riprova'); return }
    try {
      const res = await fetch(`/api/notes/${noteId}/stream`)
      if (!res.ok || !res.headers.get('x-file-etag')) throw new Error('File non disponibile')
      const blob = await res.blob()
      if (popup.closed) throw new Error('Finestra chiusa')
      const url = URL.createObjectURL(blob)
      try { popup.location.href = url } catch (e) { URL.revokeObjectURL(url); throw e }
      setTimeout(() => URL.revokeObjectURL(url), 60000)
      setSeenEtag(s => ({ ...s, [noteId]: res.headers.get('x-file-etag') }))
    } catch (e) {
      popup.close()
      notify('error', e.message || 'File non disponibile')
    }
  }
  const [rejecting, setRejecting] = useState(null) // id della nota con pannello di rifiuto aperto
  const [reasons,   setReasons]   = useState({})
  async function moderate(noteId, action, reason = '') {
    const res = await fetch(`/api/admin/notes/${noteId}/moderate`, {
      method:  'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify({ action, expectedEtag: seenEtag[noteId], ...(action === 'reject' ? { reason } : {}) }),
    })
    if (res.ok) {
      setNotes(ns => ns.filter(n => n.id !== noteId))
      notify('ok', action === 'approve' ? 'Appunto approvato.' : 'Appunto rifiutato: lo studente vedra il motivo.')
      setRejecting(null)
      return
    }
    const json = await res.json().catch(() => ({}))
    // 409 ha tre cause: solo "Nota già moderata" toglie la riga; file cambiato/assente richiede una nuova visione
    if (res.status === 409 && json.error === 'Nota già moderata') {
      setNotes(ns => ns.filter(n => n.id !== noteId))
      setRejecting(null)
      notify('error', 'Questa nota e gia stata moderata da un altro admin: ho aggiornato la lista.')
    } else if (res.status === 409) {
      setSeenEtag(s => ({ ...s, [noteId]: null }))
      notify('error', (json.error ?? 'Il file è cambiato') + ' — riaprilo con Visualizza.')
    } else {
      notify('error', json.error ?? 'Operazione non riuscita')
    }
  }

  // ── Bacheca: pubblica ─────────────────────────────────────────────────
  async function postAnnouncement(e) {
    e.preventDefault()
    setAnnStatus('loading')
    const res = await fetch('/api/admin/announcements', {
      method:  'POST',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify({ title: annTitle, body: annBody }),
    })
    if (res.ok) {
      const item = await res.json()
      setAnnouncements(a => [item, ...a])
      setAnnTitle(''); setAnnBody('')
      setAnnStatus('ok')
      setTimeout(() => setAnnStatus(null), 2000)
      notify('ok', 'Avviso pubblicato.')
    } else {
      const d = await res.json().catch(() => ({}))
      setAnnStatus('error:' + (d.error ?? 'Errore'))
    }
  }

  // ── Sblocca acquisto P2P ─────────────────────────────────────────────
  const [seenReceipts, setSeenReceipts] = useState({})
  async function viewReceipt(p) {
    const res = await fetch(`/api/admin/storage/download?key=${encodeURIComponent(p.receiptKey)}`)
    if (!res.ok) { notify('error', 'Ricevuta non disponibile'); return }
    const blob = await res.blob()
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url; a.download = p.receiptKey.split('/').pop(); a.click()
    setTimeout(() => URL.revokeObjectURL(url), 60000)
    setSeenReceipts(s => ({ ...s, [p.id]: p.receiptKey }))
  }
  async function unlockPurchase(id) {
    const res = await fetch(`/api/admin/purchases/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ expectedReceiptKey: seenReceipts[id] }) })
    if (res.ok) {
      setPurchases(ps => ps.filter(p => p.id !== id))
      notify('ok', "Accesso sbloccato per l'acquirente.")
      return
    }
    const json = await res.json().catch(() => ({}))
    if (res.status === 409) {
      setSeenReceipts(s => ({ ...s, [id]: null }))
      notify('error', 'Acquisto gia gestito o ricevuta sostituita: ricarica la pagina prima di procedere.')
    } else {
      notify('error', json.error ?? 'Operazione non riuscita')
    }
  }

  // ── Comitato ─────────────────────────────────────────────────────────
  async function addMember(e) {
    e.preventDefault()
    setCmStatus('loading')
    const res = await fetch('/api/admin/committee', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: cmName, role: cmRole, email: cmEmail || null, order: Number(cmOrder) }),
    })
    if (res.ok) {
      const item = await res.json()
      setCommittee(c => [...c, item].sort((a, b) => a.order - b.order))
      setCmName(''); setCmRole(''); setCmEmail(''); setCmOrder(0)
      setCmStatus('ok'); setTimeout(() => setCmStatus(null), 2000); notify('ok', 'Membro aggiunto.')
    } else { setCmStatus('error') }
  }

  async function saveMember(e) {
    e.preventDefault()
    setCmStatus('loading')
    const res = await fetch(`/api/admin/committee/${cmEdit.id}`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: cmEdit.name, role: cmEdit.role, email: cmEdit.email || null, order: Number(cmEdit.order) }),
    })
    if (res.ok) {
      const updated = await res.json()
      setCommittee(c => c.map(m => m.id === updated.id ? updated : m).sort((a, b) => a.order - b.order))
      setCmEdit(null); setCmStatus('saved'); setTimeout(() => setCmStatus(null), 2000); notify('ok', 'Membro salvato.')
    } else { setCmStatus('error') }
  }

  async function deleteMember(id) {
    const res = await fetch(`/api/admin/committee/${id}`, { method: 'DELETE' }).catch(() => null)
    if (!res) { notify('error', 'Rete non disponibile: riprova.'); return }
    if (!res.ok) { notify('error', 'Non rimosso: il server ha risposto con un errore. Riprova.'); return }
    setCommittee(c => c.filter(m => m.id !== id))
    notify('ok', 'Elemento rimosso.')
  }

  // ── Bacheca: svuota/disattiva ─────────────────────────────────────────
  async function deactivate(id) {
    const item = announcements.find(x => x.id === id)
    const res = await fetch(`/api/admin/announcements/${id}`, { method: 'DELETE' }).catch(() => null)
    if (!res) { notify('error', 'Rete non disponibile: riprova.'); return }
    if (!res.ok) { notify('error', 'Non rimosso: il server ha risposto con un errore. Riprova.'); return }
    setAnnouncements(a => a.filter(x => x.id !== id))
    if (item) notify('ok', 'Avviso disattivato.', { label: 'Annulla', onClick: () => reactivateAnnouncement(item) })
    else notify('ok', 'Avviso disattivato.')
  }

  async function reactivateAnnouncement(item) {
    const res = await fetch(`/api/admin/announcements/${item.id}`, { method: 'PATCH' }).catch(() => null)
    if (!res) { notify('error', 'Rete non disponibile: riprova.'); return }
    if (res.ok) {
      setAnnouncements(a => [item, ...a])
      notify('ok', 'Avviso riattivato.')
    } else {
      notify('error', "Non riuscito a riattivare l'avviso.")
    }
  }

  // ── Guida studente ────────────────────────────────────────────────────
  const [guida,      setGuida]     = useState([])
  const [gsTitle,    setGsTitle]   = useState('')
  const [gsBody,     setGsBody]    = useState('')
  const [gsOrder,    setGsOrder]   = useState(0)
  const [gsStatus,   setGsStatus]  = useState(null)
  const [gsEdit,     setGsEdit]    = useState(null) // { id, titolo, corpo, order } | null

  useEffect(() => {
    fetch('/api/admin/guida').then(r => r.json()).then(setGuida).catch(() => {})
  }, [])

  async function addGuidaSection(e) {
    e.preventDefault()
    setGsStatus('loading')
    const res = await fetch('/api/admin/guida', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ titolo: gsTitle, corpo: gsBody, order: Number(gsOrder) }),
    })
    if (res.ok) {
      const item = await res.json()
      setGuida(g => [...g, item].sort((a, b) => a.order - b.order))
      setGsTitle(''); setGsBody(''); setGsOrder(0)
      setGsStatus('ok'); setTimeout(() => setGsStatus(null), 2000); notify('ok', 'Sezione aggiunta.')
    } else { setGsStatus('error') }
  }

  async function saveGuidaSection(e) {
    e.preventDefault()
    setGsStatus('loading')
    const res = await fetch(`/api/admin/guida/${gsEdit.id}`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ titolo: gsEdit.titolo, corpo: gsEdit.corpo, order: Number(gsEdit.order) }),
    })
    if (res.ok) {
      const updated = await res.json()
      setGuida(g => g.map(s => s.id === updated.id ? updated : s).sort((a, b) => a.order - b.order))
      setGsEdit(null); setGsStatus('saved'); setTimeout(() => setGsStatus(null), 2000); notify('ok', 'Sezione salvata.')
    } else { setGsStatus('error') }
  }

  async function deleteGuidaSection(id) {
    const res = await fetch(`/api/admin/guida/${id}`, { method: 'DELETE' }).catch(() => null)
    if (!res) { notify('error', 'Rete non disponibile: riprova.'); return }
    if (!res.ok) { notify('error', 'Non rimosso: il server ha risposto con un errore. Riprova.'); return }
    setGuida(g => g.filter(s => s.id !== id))
    notify('ok', 'Elemento rimosso.')
  }

  // ── Storage MinIO browser ─────────────────────────────────────────────
  const [storageFiles,  setStorageFiles]  = useState(null)  // null = non caricato
  const [storageStatus, setStorageStatus] = useState('idle') // idle|loading|error
  const [storagePrefix, setStoragePrefix] = useState('')

  const loadStorage = useCallback(async (prefix = storagePrefix) => {
    setStorageStatus('loading')
    try {
      const res  = await fetch(`/api/admin/storage?prefix=${encodeURIComponent(prefix)}`)
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      setStorageFiles(data)
      setStorageStatus('idle')
    } catch (e) {
      setStorageStatus('error:' + (e.message ?? 'Errore'))
    }
  }, [storagePrefix])

  // Download same-origin autenticato (cookie di sessione): nessun URL S3 arriva al browser. Errori mostrati nello stato, senza navigare via dalla pagina.
  async function downloadObject(key) {
    try {
      const res = await fetch(`/api/admin/storage/download?key=${encodeURIComponent(key)}`)
      if (!res.ok) throw new Error((await res.json().catch(() => ({})))?.error ?? `Errore ${res.status}`)
      const url = URL.createObjectURL(await res.blob())
      const a   = Object.assign(document.createElement('a'), { href: url, download: key.split('/').pop() || 'file' })
      document.body.appendChild(a); a.click(); a.remove()
      setTimeout(() => URL.revokeObjectURL(url), 10_000)
    } catch (e) {
      setStorageStatus('error:' + (e.message ?? 'Errore download'))
    }
  }

  // nessun default: la console dello storage è solo locale e non viene esposta; il link compare solo se NEXT_PUBLIC_MINIO_CONSOLE è un URL esplicito raggiungibile da remoto (valore inlined al build)
  const MINIO_CONSOLE = consoleLink(process.env.NEXT_PUBLIC_MINIO_CONSOLE)

  const pending = notes.filter(n => n.status === 'PENDING_APPROVAL')

  return (
    <div className="space-y-16">
      <div role="status" aria-live="polite" className="sr-only">{notice.msg}</div>
      {notice.msg && (
        <div
          className={`fixed bottom-4 left-4 right-4 md:left-auto md:right-6 md:w-96 z-[70] border-2 border-neutral-900 px-4 py-3 text-sm font-semibold text-neutral-900 flex items-center justify-between gap-3 ${notice.type === 'error' ? 'bg-[#FF4D4D]' : 'bg-[#AAFF00]'}`}>
          <span>{notice.msg}</span>
          <span className="flex items-center gap-2 shrink-0">
            {notice.action && (
              <button type="button" onClick={() => { notice.action.onClick(); setNotice({ type: null, msg: '', action: null }) }}
                className="min-h-11 px-3 underline underline-offset-4 font-semibold">{notice.action.label}</button>
            )}
            <button type="button" aria-label="Chiudi messaggio" onClick={() => setNotice({ type: null, msg: '', action: null })}
              className="min-h-11 min-w-11 inline-flex items-center justify-center">✕</button>
          </span>
        </div>
      )}

      <ConfirmDialog confirm={confirm} onClose={() => setConfirm(null)} />

      <nav aria-label="Sezioni del pannello" className="flex flex-wrap gap-2">
        {[
          { href: '#appunti', label: 'Appunti in attesa', n: pending.length },
          { href: '#acquisti', label: 'Acquisti da verificare', n: purchases.length },
          { href: '#bacheca', label: 'Bacheca', n: announcements.length },
          { href: '#eventi', label: 'Eventi', n: events.length },
          { href: '#comitato', label: 'Comitato', n: committee.length },
          { href: '#convenzioni', label: 'Convenzioni', n: convenzioni.length },
          { href: '#guida', label: 'Guida', n: guida.length },
          { href: '#storage', label: 'Storage', n: null },
          { href: '/admin/projects/cisiamo', label: 'Pagina CiSiamo', n: null },
          { href: '/admin/projects/ramificazioni', label: 'Pagina Ramificazioni', n: null },
        ].map(({ href, label, n }) => (
          <a key={href} href={href}
            className="inline-flex items-center gap-2 min-h-11 px-4 border-2 border-neutral-900 dark:border-white text-sm font-semibold hover:bg-neutral-900 hover:text-white dark:hover:bg-white dark:hover:text-neutral-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FF4D4D] focus-visible:outline-offset-2">
            {label}
            {n != null && <span className={`px-2 py-0.5 text-xs ${n > 0 && (href === '#appunti' || href === '#acquisti') ? 'bg-[#AAFF00] text-neutral-900' : 'bg-neutral-200 text-neutral-900'}`}>{n}</span>}
          </a>
        ))}
      </nav>

      {/* ── Moderazione ────────────────────────────────────────────────── */}
      <section id="appunti" className="scroll-mt-20">
        <h2 className="font-bold text-2xl text-neutral-900 dark:text-white mb-6 tracking-tight">
          Appunti in attesa
          {pending.length > 0 && (
            <span className="ml-3 text-sm px-2 py-0.5 border-2 border-neutral-900 dark:border-white text-neutral-900 dark:text-white">
              {pending.length}
            </span>
          )}
        </h2>

        {notes.length === 0 ? (
          <p className="text-sm text-neutral-600 dark:text-neutral-400">Nessun appunto in attesa di revisione.</p>
        ) : (
          <div className="divide-y divide-neutral-200 dark:divide-neutral-800">
            {notes.map(note => (
              <div key={note.id} className="py-5 flex flex-wrap items-center justify-between gap-4">
                <div className="min-w-0">
                  <p className="font-semibold text-sm text-neutral-900 dark:text-white truncate">{note.title}</p>
                  <p className="text-xs text-neutral-600 dark:text-neutral-400 mt-0.5">
                    {note.author?.name ?? note.author?.email} ·{' '}
                    {new Date(note.createdAt).toLocaleDateString('it-IT')} ·{' '}
                    {note.price === 0 ? 'Gratuito' : `${note.price} ${note.currency}`}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-3 shrink-0">
                  <button onClick={() => viewNote(note.id)}
                    className="min-h-11 px-3 inline-flex items-center text-xs font-semibold border border-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition">
                    Visualizza
                  </button>
                  <button onClick={() => moderate(note.id, 'approve')} disabled={!seenEtag[note.id]} aria-describedby={`hint-${note.id}`}
                    className="min-h-11 inline-flex items-center px-4 text-xs font-semibold bg-[#AAFF00] text-neutral-900 hover:opacity-80 transition disabled:opacity-50 disabled:cursor-not-allowed">
                    Approva
                  </button>
                  <div className="ml-4 md:ml-8 border-l-2 border-neutral-300 dark:border-neutral-700 pl-4">
                    <button onClick={() => setRejecting(rejecting === note.id ? null : note.id)} aria-expanded={rejecting === note.id}
                      className="min-h-11 inline-flex items-center px-4 text-xs font-semibold border-2 border-neutral-900 dark:border-white text-neutral-900 dark:text-white hover:bg-neutral-100 dark:hover:bg-neutral-800 transition">
                      Rifiuta…
                    </button>
                  </div>
                </div>
                <p id={`hint-${note.id}`} className="basis-full text-xs text-neutral-700 dark:text-neutral-300">
                  {seenEtag[note.id] ? 'File visionato ✓ Ora puoi approvare.' : 'Per approvare apri prima il file con Visualizza.'}
                </p>
                {rejecting === note.id && (
                  <div className="basis-full border-2 border-neutral-900 dark:border-white p-4 space-y-3">
                    <label htmlFor={`reason-${note.id}`} className="text-sm font-semibold text-neutral-900 dark:text-white">Motivo del rifiuto (obbligatorio, lo vedra lo studente)</label>
                    <textarea id={`reason-${note.id}`} autoFocus required rows={3} maxLength={500} value={reasons[note.id] ?? ''}
                      onChange={e => setReasons(r => ({ ...r, [note.id]: e.target.value }))}
                      className="w-full border-2 border-neutral-300 dark:border-neutral-700 bg-transparent p-2 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FF4D4D] focus-visible:outline-offset-2" />
                    <p className="text-xs text-neutral-600 dark:text-neutral-400">{(reasons[note.id] ?? '').length}/500</p>
                    <div className="flex flex-wrap gap-3">
                      <button type="button" disabled={(reasons[note.id] ?? '').trim().length < 3}
                        onClick={() => moderate(note.id, 'reject', (reasons[note.id] ?? '').trim())}
                        className="min-h-11 inline-flex items-center px-5 bg-[#FF4D4D] text-neutral-900 font-semibold text-sm hover:opacity-80 transition disabled:opacity-50 disabled:cursor-not-allowed">
                        Conferma rifiuto
                      </button>
                      <button type="button" onClick={() => setRejecting(null)}
                        className="min-h-11 inline-flex items-center px-5 border-2 border-neutral-900 dark:border-white text-sm font-semibold text-neutral-900 dark:text-white hover:bg-neutral-100 dark:hover:bg-neutral-800 transition">
                        Annulla
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* ── Acquisti P2P da verificare ───────────────────────────────── */}
      <section id="acquisti" className="border-t border-neutral-200 dark:border-neutral-800 pt-12 scroll-mt-20">
        <h2 className="font-bold text-2xl text-neutral-900 dark:text-white mb-6 tracking-tight">
          Acquisti P2P da verificare
          {purchases.length > 0 && (
            <span className="ml-3 text-sm px-2 py-0.5 border-2 border-neutral-900 dark:border-white text-neutral-900 dark:text-white">
              {purchases.length}
            </span>
          )}
        </h2>
        {purchases.length === 0 ? (
          <p className="text-sm text-neutral-600 dark:text-neutral-400">Nessun acquisto in attesa di verifica.</p>
        ) : (
          <div className="divide-y divide-neutral-200 dark:divide-neutral-800">
            {purchases.map(p => (
              <div key={p.id} className="py-5 flex flex-wrap items-center justify-between gap-4">
                <div className="min-w-0 space-y-0.5">
                  <p className="font-semibold text-sm text-neutral-900 dark:text-white truncate">
                    {p.note?.title}
                  </p>
                  <p className="text-xs text-neutral-600 dark:text-neutral-400">
                    {p.user?.name ?? p.user?.email} · {p.amountPaid} {p.currency} ·{' '}
                    {new Date(p.purchasedAt).toLocaleDateString('it-IT')}
                  </p>
                  <p className="text-sm text-neutral-800 dark:text-neutral-200">
                    Prezzo della nota: <strong>{p.note?.price ?? '—'} {p.note?.currency ?? p.currency}</strong> · Venditore: <strong>{p.note?.author?.name ?? p.note?.author?.email ?? '—'}</strong> · {p.note && Number(p.amountPaid) === Number(p.note.price) && p.currency === p.note.currency ? <span className="inline-block px-2 py-0.5 bg-neutral-200 text-neutral-900 text-xs font-semibold">Prezzo invariato dall'avvio dell'acquisto</span> : <span className="inline-block px-2 py-0.5 bg-[#FF4D4D] text-neutral-900 text-xs font-semibold">Prezzo cambiato dopo l'avvio dell'acquisto</span>}
                  </p>
                  {p.receiptKey && (
                    <p className="text-xs text-neutral-600 dark:text-neutral-400">
                      Ricevuta: {p.receiptKey.split('/').pop()}
                    </p>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-3 shrink-0">
                  <button type="button" onClick={() => viewReceipt(p)} disabled={!p.receiptKey} aria-describedby={`hint-purchase-${p.id}`}
                    className="min-h-11 inline-flex items-center px-4 text-xs font-semibold border-2 border-neutral-900 dark:border-white text-neutral-900 dark:text-white hover:bg-neutral-100 dark:hover:bg-neutral-800 transition disabled:opacity-50 disabled:cursor-not-allowed">
                    Scarica ricevuta
                  </button>
                  <button
                    onClick={() => unlockPurchase(p.id)}
                    disabled={!p.receiptKey || seenReceipts[p.id] !== p.receiptKey}
                    aria-describedby={`hint-purchase-${p.id}`}
                    className="min-h-11 inline-flex items-center px-4 text-xs font-semibold bg-[#00CFCF] text-neutral-900 hover:opacity-80 transition disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    ✓ Sblocca accesso
                  </button>
                </div>
                <p id={`hint-purchase-${p.id}`} className="basis-full text-xs text-neutral-700 dark:text-neutral-300">
                  {!p.receiptKey
                    ? 'Nessuna ricevuta caricata: non si puo sbloccare.'
                    : seenReceipts[p.id] !== p.receiptKey
                      ? 'Per sbloccare apri prima la ricevuta.'
                      : `Ricevuta visionata ✓ Sblocca solo se la ricevuta riporta ${p.amountPaid} ${p.currency} versati al venditore.`}
                </p>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* ── Bacheca istituzionale ──────────────────────────────────────── */}
      <section id="bacheca" className="border-t border-neutral-200 dark:border-neutral-800 pt-12 scroll-mt-20">
        <h2 className="font-bold text-2xl text-neutral-900 dark:text-white mb-8 tracking-tight">
          Bacheca istituzionale
        </h2>

        <div className="grid md:grid-cols-2 gap-12">
          {/* Form nuovo avviso */}
          <form onSubmit={postAnnouncement} className="space-y-4">
            <h3 className="text-sm font-semibold text-neutral-700 dark:text-neutral-300">Nuovo avviso</h3>
            <div className="space-y-1">
              <label htmlFor="ann-title" className="text-sm font-semibold text-neutral-700 dark:text-neutral-300">Titolo</label>
              <input id="ann-title"
                type="text" required value={annTitle} onChange={e => setAnnTitle(e.target.value)}
                placeholder="Es. Riunione assemblea 15 giugno"
                className="min-h-11 w-full border-b border-neutral-300 dark:border-neutral-700 bg-transparent py-2 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FF4D4D] focus-visible:outline-offset-2 focus:border-neutral-900 dark:focus:border-white transition"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="ann-body" className="text-sm font-semibold text-neutral-700 dark:text-neutral-300">Testo</label>
              <textarea id="ann-body"
                required rows={3} value={annBody} onChange={e => setAnnBody(e.target.value)}
                placeholder="Testo dell'avviso…"
                className="w-full border-b border-neutral-300 dark:border-neutral-700 bg-transparent py-2 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FF4D4D] focus-visible:outline-offset-2 focus:border-neutral-900 dark:focus:border-white transition resize-none"
              />
            </div>
            {annStatus === 'ok' && <p role="status" className="text-ink-acid dark:text-brand-acid text-sm font-semibold">✓ Avviso pubblicato.</p>}
            {annStatus?.startsWith('error') && <p role="alert" className="text-ink-red dark:text-brand-red text-sm font-semibold">{annStatus.replace('error:','')}</p>}
            <button type="submit" disabled={annStatus === 'loading'}
              className="min-h-11 px-5 py-2.5 bg-neutral-900 dark:bg-white text-white dark:text-neutral-900 text-sm font-semibold hover:opacity-75 transition disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FF4D4D] focus-visible:outline-offset-2">
              {annStatus === 'loading' ? 'Pubblicazione…' : 'Pubblica avviso'}
            </button>
          </form>

          {/* Avvisi attivi */}
          <div>
            <h3 className="text-sm font-semibold text-neutral-700 dark:text-neutral-300 mb-4">
              Avvisi attivi
              {announcements.length > 0 && (
                <span className="ml-2 text-xs text-neutral-600 dark:text-neutral-400">({announcements.length})</span>
              )}
            </h3>
            {announcements.length === 0 ? (
              <p className="text-xs text-neutral-600 dark:text-neutral-400">Nessun avviso attivo.</p>
            ) : (
              <div className="space-y-3">
                {announcements.map(a => (
                  <div key={a.id}
                    className="flex items-start justify-between gap-4 px-4 py-3 border border-neutral-200 dark:border-neutral-800">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-neutral-900 dark:text-white truncate">{a.title}</p>
                      <p className="text-xs text-neutral-600 dark:text-neutral-400 mt-0.5 line-clamp-1">{a.body}</p>
                      <p className="text-xs text-neutral-600 dark:text-neutral-400 mt-1">
                        {new Date(a.createdAt).toLocaleDateString('it-IT')}
                      </p>
                    </div>
                    <button
                      onClick={() => deactivate(a.id)}
                      className="shrink-0 min-h-11 px-3 inline-flex items-center text-sm text-neutral-600 dark:text-neutral-400 hover:text-[#FF4D4D] transition underline underline-offset-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FF4D4D] focus-visible:outline-offset-2"
                      title="Disattiva avviso"
                    >
                      Disattiva
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* ── Gestione Eventi ───────────────────────────────────────────── */}
      <section id="eventi" className="border-t border-neutral-200 dark:border-neutral-800 pt-12 scroll-mt-20">
        <h2 className="font-bold text-2xl text-neutral-900 dark:text-white mb-8 tracking-tight">Gestione eventi</h2>
        <div className="grid md:grid-cols-2 gap-12">
          <form onSubmit={addEvent} className="space-y-3">
            <h3 className="text-sm font-semibold text-neutral-700 dark:text-neutral-300">Aggiungi evento</h3>
            {[
              { id: 'ev-title', label: 'Titolo *', value: evTitle, set: setEvTitle, type: 'text',     placeholder: 'Es. Masterclass Composizione' },
              { id: 'ev-tipo',  label: 'Tipo',     value: evTipo,  set: setEvTipo,  type: 'text',     placeholder: 'Concerto / Masterclass / Festival…' },
              { id: 'ev-luogo', label: 'Luogo',    value: evLuogo, set: setEvLuogo, type: 'text',     placeholder: 'Es. Conservatorio CSI' },
              { id: 'ev-date',  label: 'Data *',   value: evDate,  set: setEvDate,  type: 'datetime-local', placeholder: '' },
            ].map(({ id, label, value, set, type, placeholder }) => (
              <div key={id} className="space-y-1">
                <label htmlFor={id} className="text-sm font-semibold text-neutral-700 dark:text-neutral-300">{label}</label>
                <input id={id} type={type} value={value} onChange={e => set(e.target.value)} placeholder={placeholder}
                  className="min-h-11 w-full border-b border-neutral-300 dark:border-neutral-700 bg-transparent py-1.5 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FF4D4D] focus-visible:outline-offset-2 focus:border-neutral-900 dark:focus:border-white transition" />
              </div>
            ))}
            <div className="space-y-1">
              <label htmlFor="ev-desc" className="text-sm font-semibold text-neutral-700 dark:text-neutral-300">Descrizione</label>
              <textarea id="ev-desc" rows={2} value={evDesc} onChange={e => setEvDesc(e.target.value)}
                className="w-full border-b border-neutral-300 dark:border-neutral-700 bg-transparent py-1.5 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FF4D4D] focus-visible:outline-offset-2 focus:border-neutral-900 dark:focus:border-white transition resize-none" />
            </div>
            {evStatus === 'ok'    && <p role="status" className="text-ink-acid dark:text-brand-acid text-sm font-semibold">✓ Evento aggiunto.</p>}
            {evStatus === 'error' && <p role="alert" className="text-ink-red dark:text-brand-red text-sm font-semibold">Non salvato: controlla i campi e riprova.</p>}
            <button type="submit" disabled={evStatus === 'loading'}
              className="min-h-11 px-5 py-2 bg-neutral-900 dark:bg-white text-white dark:text-neutral-900 text-xs font-semibold hover:opacity-75 transition disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FF4D4D] focus-visible:outline-offset-2">
              {evStatus === 'loading' ? 'Salvataggio…' : 'Aggiungi evento'}
            </button>
          </form>
          <div>
            <h3 className="text-sm font-semibold text-neutral-700 dark:text-neutral-300 mb-4">
              Prossimi eventi <span className="text-xs text-neutral-600 dark:text-neutral-400">({events.length})</span>
            </h3>
            {events.length === 0
              ? <p className="text-xs text-neutral-600 dark:text-neutral-400">Nessun evento.</p>
              : <div className="space-y-3 max-h-64 overflow-y-auto">
                  {events.map(ev => (
                    <div key={ev.id} className="flex items-center justify-between gap-4 px-3 py-2 border border-neutral-200 dark:border-neutral-800">
                      <div>
                        <p className="text-xs font-semibold text-neutral-900 dark:text-white">{ev.title}</p>
                        <p className="text-xs text-neutral-600 dark:text-neutral-400">
                          {new Date(ev.date).toLocaleDateString('it-IT')} · {ev.luogo ?? '—'}
                        </p>
                      </div>
                      <button onClick={() => askConfirm({ title: 'Rimuovere questo elemento?', message: ev.title, confirmLabel: 'Rimuovi', onConfirm: () => deleteEvent(ev.id) })}
                        className="min-h-11 px-3 inline-flex items-center text-sm text-neutral-600 dark:text-neutral-400 hover:text-[#FF4D4D] transition shrink-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FF4D4D] focus-visible:outline-offset-2">Rimuovi</button>
                    </div>
                  ))}
                </div>
            }
          </div>
        </div>
      </section>

      {/* ── Gestione Comitato ────────────────────────────────────────── */}
      <section id="comitato" className="border-t border-neutral-200 dark:border-neutral-800 pt-12 scroll-mt-20">
        <h2 className="font-bold text-2xl text-neutral-900 dark:text-white mb-8 tracking-tight">Gestione comitato</h2>
        <div className="grid md:grid-cols-2 gap-12">

          {/* Form aggiunta / modifica */}
          {cmEdit ? (
            <form onSubmit={saveMember} className="space-y-3">
              <h3 className="text-sm font-semibold text-neutral-700 dark:text-neutral-300">Modifica membro</h3>
              {[
                { id: 'cm-edit-name',  label: 'Nome *',   val: cmEdit.name,  key: 'name' },
                { id: 'cm-edit-role',  label: 'Carica *', val: cmEdit.role,  key: 'role' },
                { id: 'cm-edit-email', label: 'Email',    val: cmEdit.email ?? '', key: 'email' },
              ].map(({ id, label, val, key }) => (
                <div key={key} className="space-y-1">
                  <label htmlFor={id} className="text-sm font-semibold text-neutral-700 dark:text-neutral-300">{label}</label>
                  <input id={id} type="text" value={val}
                    onChange={e => setCmEdit(prev => ({ ...prev, [key]: e.target.value }))}
                    className="min-h-11 w-full border-b border-neutral-300 dark:border-neutral-700 bg-transparent py-1.5 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FF4D4D] focus-visible:outline-offset-2 focus:border-neutral-900 dark:focus:border-white transition" />
                </div>
              ))}
              <div className="space-y-1">
                <label htmlFor="cm-edit-order" className="text-sm font-semibold text-neutral-700 dark:text-neutral-300">Ordine</label>
                <input id="cm-edit-order" type="number" value={cmEdit.order}
                  onChange={e => setCmEdit(prev => ({ ...prev, order: e.target.value }))}
                  className="min-h-11 w-24 border-b border-neutral-300 dark:border-neutral-700 bg-transparent py-1.5 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FF4D4D] focus-visible:outline-offset-2" />
              </div>
              {cmStatus === 'saved' && <p role="status" className="text-ink-acid dark:text-brand-acid text-sm font-semibold">✓ Salvato.</p>}
              {cmStatus === 'error' && <p role="alert" className="text-ink-red dark:text-brand-red text-sm font-semibold">Non salvato: controlla i campi e riprova.</p>}
              <div className="flex gap-3">
                <button type="submit" disabled={cmStatus === 'loading'}
                  className="min-h-11 px-5 py-2 bg-neutral-900 dark:bg-white text-white dark:text-neutral-900 text-xs font-semibold hover:opacity-75 transition disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FF4D4D] focus-visible:outline-offset-2">
                  {cmStatus === 'loading' ? 'Salvataggio…' : 'Salva modifiche'}
                </button>
                <button type="button" onClick={() => setCmEdit(null)}
                  className="min-h-11 px-4 py-2 border border-neutral-300 dark:border-neutral-700 text-xs font-semibold text-neutral-600 dark:text-neutral-400 hover:opacity-75 transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FF4D4D] focus-visible:outline-offset-2">
                  Annulla
                </button>
              </div>
            </form>
          ) : (
            <form onSubmit={addMember} className="space-y-3">
              <h3 className="text-sm font-semibold text-neutral-700 dark:text-neutral-300">Aggiungi membro</h3>
              {[
                { id: 'cm-name',  label: 'Nome *',   value: cmName,  set: setCmName,  placeholder: 'Es. Mario Rossi' },
                { id: 'cm-role',  label: 'Carica *', value: cmRole,  set: setCmRole,  placeholder: 'Es. Presidente' },
                { id: 'cm-email', label: 'Email',    value: cmEmail, set: setCmEmail, placeholder: 'Es. mario@conservatorio.ch' },
              ].map(({ id, label, value, set, placeholder }) => (
                <div key={id} className="space-y-1">
                  <label htmlFor={id} className="text-sm font-semibold text-neutral-700 dark:text-neutral-300">{label}</label>
                  <input id={id} type="text" value={value} onChange={e => set(e.target.value)} placeholder={placeholder}
                    className="min-h-11 w-full border-b border-neutral-300 dark:border-neutral-700 bg-transparent py-1.5 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FF4D4D] focus-visible:outline-offset-2 focus:border-neutral-900 dark:focus:border-white transition" />
                </div>
              ))}
              <div className="space-y-1">
                <label htmlFor="cm-order" className="text-sm font-semibold text-neutral-700 dark:text-neutral-300">Ordine visualizzazione</label>
                <input id="cm-order" type="number" value={cmOrder} onChange={e => setCmOrder(e.target.value)} min={0}
                  className="min-h-11 w-24 border-b border-neutral-300 dark:border-neutral-700 bg-transparent py-1.5 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FF4D4D] focus-visible:outline-offset-2" />
              </div>
              {cmStatus === 'ok'    && <p role="status" className="text-ink-acid dark:text-brand-acid text-sm font-semibold">✓ Membro aggiunto.</p>}
              {cmStatus === 'error' && <p role="alert" className="text-ink-red dark:text-brand-red text-sm font-semibold">Non salvato: controlla i campi e riprova.</p>}
              <button type="submit" disabled={cmStatus === 'loading'}
                className="min-h-11 px-5 py-2 bg-neutral-900 dark:bg-white text-white dark:text-neutral-900 text-xs font-semibold hover:opacity-75 transition disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FF4D4D] focus-visible:outline-offset-2">
                {cmStatus === 'loading' ? 'Salvataggio…' : 'Aggiungi membro'}
              </button>
            </form>
          )}

          {/* Lista membri */}
          <div>
            <h3 className="text-sm font-semibold text-neutral-700 dark:text-neutral-300 mb-4">
              Comitato attuale <span className="text-xs text-neutral-600 dark:text-neutral-400">({committee.length})</span>
            </h3>
            {committee.length === 0
              ? <p className="text-xs text-neutral-600 dark:text-neutral-400">Nessun membro nel comitato.</p>
              : <div className="space-y-2 max-h-72 overflow-y-auto">
                  {committee.map(m => (
                    <div key={m.id} className="flex items-center justify-between gap-4 px-3 py-2.5 border border-neutral-200 dark:border-neutral-800">
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-neutral-900 dark:text-white truncate">{m.name}</p>
                        <p className="text-xs text-neutral-600 dark:text-neutral-400">{m.role}</p>
                        {m.email && <p className="text-xs text-neutral-600 dark:text-neutral-400">{m.email}</p>}
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button onClick={() => setCmEdit({ ...m })}
                          className="min-h-11 px-3 inline-flex items-center text-sm text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FF4D4D] focus-visible:outline-offset-2">Modifica</button>
                        <button onClick={() => askConfirm({ title: 'Rimuovere questo elemento?', message: m.name, confirmLabel: 'Rimuovi', onConfirm: () => deleteMember(m.id) })}
                          className="min-h-11 px-3 inline-flex items-center text-sm text-neutral-600 dark:text-neutral-400 hover:text-[#FF4D4D] transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FF4D4D] focus-visible:outline-offset-2">Rimuovi</button>
                      </div>
                    </div>
                  ))}
                </div>
            }
          </div>
        </div>
      </section>

      {/* ── Gestione Convenzioni ──────────────────────────────────────── */}
      <section id="convenzioni" className="border-t border-neutral-200 dark:border-neutral-800 pt-12 scroll-mt-20">
        <h2 className="font-bold text-2xl text-neutral-900 dark:text-white mb-8 tracking-tight">Gestione convenzioni</h2>
        <div className="grid md:grid-cols-2 gap-12">
          <form onSubmit={addConvenzione} className="space-y-3">
            <h3 className="text-sm font-semibold text-neutral-700 dark:text-neutral-300">Aggiungi convenzione</h3>
            {[
              { id: 'cv-title', label: 'Titolo *',    value: cvTitle, set: setCvTitle, placeholder: 'Es. Libreria Melisa' },
              { id: 'cv-sub',   label: 'Sottotitolo', value: cvSub,   set: setCvSub,   placeholder: 'Es. Sconto 15% su tutto' },
            ].map(({ id, label, value, set, placeholder }) => (
              <div key={id} className="space-y-1">
                <label htmlFor={id} className="text-sm font-semibold text-neutral-700 dark:text-neutral-300">{label}</label>
                <input id={id} type="text" value={value} onChange={e => set(e.target.value)} placeholder={placeholder}
                  className="min-h-11 w-full border-b border-neutral-300 dark:border-neutral-700 bg-transparent py-1.5 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FF4D4D] focus-visible:outline-offset-2 focus:border-neutral-900 dark:focus:border-white transition" />
              </div>
            ))}
            <p className="text-xs text-neutral-600 dark:text-neutral-400">
              Le foto delle convenzioni non si caricano ancora da qui: serve un intervento tecnico.
            </p>
            {cvStatus === 'ok'    && <p role="status" className="text-ink-acid dark:text-brand-acid text-sm font-semibold">✓ Aggiunta.</p>}
            {cvStatus === 'error' && <p role="alert" className="text-ink-red dark:text-brand-red text-sm font-semibold">Non salvato: controlla i campi e riprova.</p>}
            <button type="submit" disabled={cvStatus === 'loading'}
              className="min-h-11 px-5 py-2 bg-neutral-900 dark:bg-white text-white dark:text-neutral-900 text-xs font-semibold hover:opacity-75 transition disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FF4D4D] focus-visible:outline-offset-2">
              {cvStatus === 'loading' ? 'Salvataggio…' : 'Aggiungi convenzione'}
            </button>
          </form>
          <div>
            <h3 className="text-sm font-semibold text-neutral-700 dark:text-neutral-300 mb-4">
              Convenzioni attive <span className="text-xs text-neutral-600 dark:text-neutral-400">({convenzioni.length})</span>
            </h3>
            {convenzioni.length === 0
              ? <p className="text-xs text-neutral-600 dark:text-neutral-400">Nessuna convenzione.</p>
              : <div className="space-y-3 max-h-64 overflow-y-auto">
                  {convenzioni.map(c => (
                    <div key={c.id} className="flex items-center justify-between gap-4 px-3 py-2 border border-neutral-200 dark:border-neutral-800">
                      <div>
                        <p className="text-xs font-semibold text-neutral-900 dark:text-white">{c.title}</p>
                        {c.subtitle && <p className="text-xs text-neutral-600 dark:text-neutral-400">{c.subtitle}</p>}
                      </div>
                      <button onClick={() => askConfirm({ title: 'Rimuovere questo elemento?', message: c.title, confirmLabel: 'Rimuovi', onConfirm: () => deleteConvenzione(c.id) })}
                        className="min-h-11 px-3 inline-flex items-center text-sm text-neutral-600 dark:text-neutral-400 hover:text-[#FF4D4D] transition shrink-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FF4D4D] focus-visible:outline-offset-2">Rimuovi</button>
                    </div>
                  ))}
                </div>
            }
          </div>
        </div>
      </section>

      {/* ── Guida Studente ───────────────────────────────────────────────── */}
      <section id="guida" className="border-t border-neutral-200 dark:border-neutral-800 pt-12 scroll-mt-20">
        <h2 className="font-bold text-2xl text-neutral-900 dark:text-white mb-8 tracking-tight">Guida per lo studente</h2>
        <div className="grid md:grid-cols-2 gap-12">

          {/* Form aggiunta / modifica */}
          {gsEdit ? (
            <form onSubmit={saveGuidaSection} className="space-y-3">
              <h3 className="text-sm font-semibold text-neutral-700 dark:text-neutral-300">Modifica sezione</h3>
              <div className="space-y-1">
                <label htmlFor="gs-edit-title" className="text-sm font-semibold text-neutral-700 dark:text-neutral-300">Titolo *</label>
                <input id="gs-edit-title" type="text" value={gsEdit.titolo}
                  onChange={e => setGsEdit(p => ({ ...p, titolo: e.target.value }))}
                  className="min-h-11 w-full border-b border-neutral-300 dark:border-neutral-700 bg-transparent py-1.5 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FF4D4D] focus-visible:outline-offset-2 focus:border-neutral-900 dark:focus:border-white transition" />
              </div>
              <div className="space-y-1">
                <label htmlFor="gs-edit-body" className="text-sm font-semibold text-neutral-700 dark:text-neutral-300">Testo *</label>
                <textarea id="gs-edit-body" rows={6} value={gsEdit.corpo}
                  onChange={e => setGsEdit(p => ({ ...p, corpo: e.target.value }))}
                  className="w-full border border-neutral-300 dark:border-neutral-700 bg-transparent p-2 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FF4D4D] focus-visible:outline-offset-2 focus:border-neutral-900 dark:focus:border-white transition resize-y" />
              </div>
              <div className="space-y-1">
                <label htmlFor="gs-edit-order" className="text-sm font-semibold text-neutral-700 dark:text-neutral-300">Ordine</label>
                <input id="gs-edit-order" type="number" value={gsEdit.order}
                  onChange={e => setGsEdit(p => ({ ...p, order: e.target.value }))}
                  className="min-h-11 w-24 border-b border-neutral-300 dark:border-neutral-700 bg-transparent py-1.5 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FF4D4D] focus-visible:outline-offset-2" />
              </div>
              {gsStatus === 'saved' && <p role="status" className="text-ink-acid dark:text-brand-acid text-sm font-semibold">✓ Salvato.</p>}
              {gsStatus === 'error' && <p role="alert" className="text-ink-red dark:text-brand-red text-sm font-semibold">Non salvato: controlla i campi e riprova.</p>}
              <div className="flex gap-3">
                <button type="submit" disabled={gsStatus === 'loading'}
                  className="min-h-11 px-5 py-2 bg-neutral-900 dark:bg-white text-white dark:text-neutral-900 text-xs font-semibold hover:opacity-75 transition disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FF4D4D] focus-visible:outline-offset-2">
                  {gsStatus === 'loading' ? 'Salvataggio…' : 'Salva'}
                </button>
                <button type="button" onClick={() => setGsEdit(null)}
                  className="min-h-11 px-4 py-2 border border-neutral-300 dark:border-neutral-700 text-xs font-semibold text-neutral-600 dark:text-neutral-400 hover:opacity-75 transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FF4D4D] focus-visible:outline-offset-2">
                  Annulla
                </button>
              </div>
            </form>
          ) : (
            <form onSubmit={addGuidaSection} className="space-y-3">
              <h3 className="text-sm font-semibold text-neutral-700 dark:text-neutral-300">Aggiungi sezione</h3>
              <div className="space-y-1">
                <label htmlFor="gs-title" className="text-sm font-semibold text-neutral-700 dark:text-neutral-300">Titolo *</label>
                <input id="gs-title" type="text" value={gsTitle} onChange={e => setGsTitle(e.target.value)} placeholder="Es. 7. Borse di mobilità"
                  className="min-h-11 w-full border-b border-neutral-300 dark:border-neutral-700 bg-transparent py-1.5 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FF4D4D] focus-visible:outline-offset-2 focus:border-neutral-900 dark:focus:border-white transition" />
              </div>
              <div className="space-y-1">
                <label htmlFor="gs-body" className="text-sm font-semibold text-neutral-700 dark:text-neutral-300">Testo *</label>
                <textarea id="gs-body" rows={6} value={gsBody} onChange={e => setGsBody(e.target.value)} placeholder="Testo della sezione…"
                  className="w-full border border-neutral-300 dark:border-neutral-700 bg-transparent p-2 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FF4D4D] focus-visible:outline-offset-2 focus:border-neutral-900 dark:focus:border-white transition resize-y" />
              </div>
              <div className="space-y-1">
                <label htmlFor="gs-order" className="text-sm font-semibold text-neutral-700 dark:text-neutral-300">Ordine visualizzazione</label>
                <input id="gs-order" type="number" value={gsOrder} onChange={e => setGsOrder(e.target.value)} min={0}
                  className="min-h-11 w-24 border-b border-neutral-300 dark:border-neutral-700 bg-transparent py-1.5 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FF4D4D] focus-visible:outline-offset-2" />
              </div>
              {gsStatus === 'ok'    && <p role="status" className="text-ink-acid dark:text-brand-acid text-sm font-semibold">✓ Sezione aggiunta.</p>}
              {gsStatus === 'error' && <p role="alert" className="text-ink-red dark:text-brand-red text-sm font-semibold">Non salvato: controlla i campi e riprova.</p>}
              <button type="submit" disabled={gsStatus === 'loading'}
                className="min-h-11 px-5 py-2 bg-neutral-900 dark:bg-white text-white dark:text-neutral-900 text-xs font-semibold hover:opacity-75 transition disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FF4D4D] focus-visible:outline-offset-2">
                {gsStatus === 'loading' ? 'Salvataggio…' : 'Aggiungi sezione'}
              </button>
            </form>
          )}

          {/* Lista sezioni */}
          <div>
            <h3 className="text-sm font-semibold text-neutral-700 dark:text-neutral-300 mb-4">
              Sezioni attuali <span className="text-xs text-neutral-600 dark:text-neutral-400">({guida.length})</span>
            </h3>
            <p className="text-xs text-neutral-600 dark:text-neutral-400 mb-3">
              Se il DB è vuoto, la pagina mostra il contenuto statico predefinito.
            </p>
            {guida.length === 0
              ? <p className="text-xs text-neutral-600 dark:text-neutral-400">Nessuna sezione nel DB (si usa il fallback statico).</p>
              : <div className="space-y-2 max-h-80 overflow-y-auto">
                  {guida.map(s => (
                    <div key={s.id} className="flex items-start justify-between gap-4 px-3 py-2.5 border border-neutral-200 dark:border-neutral-800">
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-neutral-900 dark:text-white truncate">{s.titolo}</p>
                        <p className="text-xs text-neutral-600 dark:text-neutral-400 mt-0.5 line-clamp-2">{s.corpo}</p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0 mt-0.5">
                        <button onClick={() => setGsEdit({ ...s })}
                          className="min-h-11 px-3 inline-flex items-center text-sm text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FF4D4D] focus-visible:outline-offset-2">Modifica</button>
                        <button onClick={() => askConfirm({ title: 'Rimuovere questo elemento?', message: s.titolo, confirmLabel: 'Rimuovi', onConfirm: () => deleteGuidaSection(s.id) })}
                          className="min-h-11 px-3 inline-flex items-center text-sm text-neutral-600 dark:text-neutral-400 hover:text-[#FF4D4D] transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FF4D4D] focus-visible:outline-offset-2">Rimuovi</button>
                      </div>
                    </div>
                  ))}
                </div>
            }
          </div>
        </div>
      </section>

      {/* ── Storage MinIO ────────────────────────────────────────────────── */}
      <section id="storage" className="border-t border-neutral-200 dark:border-neutral-800 pt-12 scroll-mt-20">
        <div className="flex items-start justify-between mb-8">
          <h2 className="font-bold text-2xl text-neutral-900 dark:text-white tracking-tight">Storage MinIO</h2>
          {MINIO_CONSOLE ? (
            <a href={MINIO_CONSOLE} target="_blank" rel="noopener noreferrer"
              className="min-h-11 inline-flex items-center px-3 text-sm border border-neutral-300 dark:border-neutral-700 text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white hover:border-neutral-900 dark:hover:border-white transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FF4D4D] focus-visible:outline-offset-2">
              Apri console MinIO →
            </a>
          ) : (
            <p className="text-xs text-neutral-600 dark:text-neutral-400 max-w-[16rem] text-right">
              Console dello storage non esposta: accesso solo locale sul server. I file si scaricano dall'elenco qui sotto.
            </p>
          )}
        </div>

        <div className="space-y-4">
          <div className="flex gap-3">
            <label htmlFor="storage-prefix" className="sr-only">Prefisso dei file</label>
            <input id="storage-prefix" type="text" value={storagePrefix} onChange={e => setStoragePrefix(e.target.value)}
              placeholder="Prefisso (es. notes/)" onKeyDown={e => e.key === 'Enter' && loadStorage()}
              className="min-h-11 flex-1 border-b border-neutral-300 dark:border-neutral-700 bg-transparent py-1.5 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FF4D4D] focus-visible:outline-offset-2 focus:border-neutral-900 dark:focus:border-white transition" />
            <button onClick={() => loadStorage()} disabled={storageStatus === 'loading'}
              className="min-h-11 px-4 py-1.5 bg-neutral-900 dark:bg-white text-white dark:text-neutral-900 text-xs font-semibold hover:opacity-75 transition disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FF4D4D] focus-visible:outline-offset-2">
              {storageStatus === 'loading' ? '…' : 'Carica'}
            </button>
          </div>

          {storageStatus.startsWith('error') && (
            <p role="alert" className="text-sm font-semibold text-ink-red dark:text-brand-red">{storageStatus.replace('error:', '')}</p>
          )}

          {storageFiles === null && storageStatus !== 'loading' && (
            <p className="text-xs text-neutral-600 dark:text-neutral-400">Clicca "Carica" per visualizzare i file nel bucket.</p>
          )}

          {Array.isArray(storageFiles) && (
            <div>
              <p className="text-xs text-neutral-600 dark:text-neutral-400 mb-3">{storageFiles.length} oggetti trovati</p>
              {storageFiles.length === 0
                ? <p className="text-xs text-neutral-600 dark:text-neutral-400">Nessun file con questo prefisso.</p>
                : <div className="divide-y divide-neutral-200 dark:divide-neutral-800 max-h-96 overflow-y-auto">
                    {storageFiles.map(f => (
                      <div key={f.key} className="py-2.5 flex items-center justify-between gap-4">
                        <div className="min-w-0">
                          <p className="text-xs text-neutral-900 dark:text-white truncate">{f.key}</p>
                          <p className="text-xs text-neutral-600 dark:text-neutral-400 mt-0.5">
                            {f.size != null ? `${(f.size / 1024).toFixed(1)} KB` : ''}
                            {f.lastModified ? ` · ${new Date(f.lastModified).toLocaleDateString('it-IT')}` : ''}
                          </p>
                        </div>
                        <button onClick={() => downloadObject(f.key)}
                          className="min-h-11 px-3 inline-flex items-center text-sm border border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white hover:border-neutral-900 dark:hover:border-white transition shrink-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FF4D4D] focus-visible:outline-offset-2">
                          Scarica ↓
                        </button>
                      </div>
                    ))}
                  </div>
              }
            </div>
          )}
        </div>
      </section>

    </div>
  )
}
