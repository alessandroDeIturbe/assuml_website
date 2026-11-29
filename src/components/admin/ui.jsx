'use client'
import { useState, useEffect, useRef, useCallback } from 'react'
import { Kbd, btn, btnDanger, btnLink } from '@/components/admin/parts'

// Ritardo prima di inviare un'azione irreversibile (approvazione, rifiuto, sblocco): nel frattempo si può annullare
export const COMMIT_DELAY_MS = 6000

// Vero quando il tasto arriva da un campo di testo: lì le scorciatoie sono disattive
// le caselle di selezione e i pulsanti non contano come campi: con il focus su una casella le scorciatoie funzionano
export function isTyping(e) {
  const t = e.target
  if (!(t instanceof HTMLElement)) return false
  if (t.tagName === 'INPUT') return !['checkbox', 'radio', 'button', 'submit', 'reset'].includes(t.type)
  return t.isContentEditable || ['TEXTAREA', 'SELECT'].includes(t.tagName)
}

// fetch JSON con un errore leggibile. URL, metodi e corpi sono quelli delle API esistenti.
export async function sendJson(url, method, body) {
  const init = body === undefined ? { method } : { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
  const res = await fetch(url, init).catch(() => null)
  if (!res) return { ok: false, status: 0, error: 'Rete non disponibile: riprova.' }
  const data = await res.json().catch(() => ({}))
  if (res.ok) return { ok: true, status: res.status, data }
  return { ok: false, status: res.status, error: data?.error ?? `Il server ha risposto con un errore (${res.status}). Riprova.` }
}

// Notifiche non bloccanti: i successi spariscono dopo 6 s (8 s con un'azione), gli errori restano finché non si chiudono
export function useNotice() {
  const [notice, setNotice] = useState(null)
  const timer = useRef(null)
  const close = useCallback(() => { clearTimeout(timer.current); setNotice(null) }, [])
  const notify = useCallback((type, msg, action = null) => {
    clearTimeout(timer.current)
    setNotice({ type, msg, action })
    if (type !== 'error') timer.current = setTimeout(() => setNotice(null), action ? 8000 : 6000)
  }, [])
  useEffect(() => () => clearTimeout(timer.current), [])
  return { notice, notify, close }
}

export function Notice({ notice, onClose }) {
  const isError = notice?.type === 'error'
  return (
    <>
      <div role="status" aria-live="polite" className="sr-only">{notice && !isError ? notice.msg : ''}</div>
      <div role="alert" className="sr-only">{isError ? notice.msg : ''}</div>
      {notice && (
        <div className={`fixed left-4 bottom-4 z-[70] w-[min(520px,calc(100vw-2rem))] border-2 px-4 py-2 flex items-center justify-between gap-3 text-sm font-semibold motion-safe:animate-fade-in ${isError ? 'border-neutral-900 bg-[#FF4D4D] text-neutral-900' : 'border-neutral-900 bg-neutral-900 text-white dark:border-white dark:bg-white dark:text-neutral-900'}`}>
          <span>{notice.msg}</span>
          <span className="flex items-center gap-2 shrink-0">
            {notice.action && (
              <button type="button" onClick={() => { const run = notice.action.onClick; onClose(); run() }}
                className="min-h-11 px-2 underline underline-offset-4 font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-current focus-visible:outline-offset-2">{notice.action.label}</button>
            )}
            <button type="button" onClick={onClose} aria-label="Chiudi messaggio"
              className="min-h-11 min-w-11 inline-flex items-center justify-center focus-visible:outline focus-visible:outline-2 focus-visible:outline-current focus-visible:outline-offset-2">✕</button>
          </span>
        </div>
      )}
    </>
  )
}

// Dialogo di conferma nativo (<dialog>): focus trap, Esc e ritorno del focus gestiti dal browser
export function ConfirmDialog({ confirm, onClose }) {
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
          <p className="text-[15px]">{confirm.message}</p>
          <div className="flex flex-wrap justify-end gap-3">
            <button type="button" autoFocus onClick={onClose} className={btn}>Mantieni</button>
            <button type="button" onClick={() => { confirm.onConfirm(); onClose() }} className={btnDanger}>{confirm.confirmLabel ?? 'Rimuovi'}</button>
          </div>
        </div>
      )}
    </dialog>
  )
}

export function InfoDialog({ open, onClose, title, children }) {
  const ref = useRef(null)
  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) d.showModal()
    if (!open && d.open) d.close()
  }, [open])
  return (
    <dialog ref={ref} onClose={onClose} aria-labelledby="info-title"
      className="p-0 border-2 border-neutral-900 dark:border-white bg-white dark:bg-[#121212] text-neutral-900 dark:text-white w-[calc(100%-2rem)] max-w-md backdrop:bg-black/60">
      <div className="p-6 space-y-4">
        <h2 id="info-title" className="text-xl">{title}</h2>
        {children}
        <div className="flex justify-end">
          <button type="button" autoFocus onClick={onClose} className={btn}>Chiudi</button>
        </div>
      </div>
    </dialog>
  )
}

// Commit ritardato: schedule(id, etichetta, funzione) esegue la funzione dopo COMMIT_DELAY_MS; cancel(id) la ferma
// (senza id ferma l'ultima programmata). Smontare il componente o chiudere la pagina NON invia nulla.
export function useDelayedCommit() {
  const [pending, setPending] = useState({})
  const [now, setNow] = useState(() => Date.now())
  const timers = useRef({})
  const order = useRef([])
  const hasPending = Object.keys(pending).length > 0

  useEffect(() => {
    if (!hasPending) return
    const tick = setInterval(() => setNow(Date.now()), 250)
    const warn = (e) => { e.preventDefault(); e.returnValue = '' }
    // i link interni (barra laterale, navbar) smontano la coda senza beforeunload: si chiede conferma
    const guard = (e) => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
      const a = e.target instanceof Element ? e.target.closest('a[href]') : null
      if (!a || a.target === '_blank' || a.hasAttribute('download') || /^(#|mailto:)/.test(a.getAttribute('href'))) return
      if (window.confirm('Ci sono invii in sospeso: se lasci la pagina vengono annullati. Uscire comunque?')) Object.keys(timers.current).forEach(id => { clearTimeout(timers.current[id]); forget(id) })
      else { e.preventDefault(); e.stopPropagation() }
    }
    window.addEventListener('beforeunload', warn)
    document.addEventListener('click', guard, true)
    return () => { clearInterval(tick); window.removeEventListener('beforeunload', warn); document.removeEventListener('click', guard, true) }
  }, [hasPending])

  useEffect(() => () => { Object.values(timers.current).forEach(clearTimeout) }, [])

  function forget(id) {
    delete timers.current[id]
    order.current = order.current.filter(x => x !== id)
    setPending(p => { const n = { ...p }; delete n[id]; return n })
  }

  function schedule(id, label, run) {
    if (timers.current[id]) return
    const until = Date.now() + COMMIT_DELAY_MS
    setNow(Date.now())
    setPending(p => ({ ...p, [id]: { label, until } }))
    order.current.push(id)
    timers.current[id] = setTimeout(() => { forget(id); run() }, COMMIT_DELAY_MS)
  }

  function cancel(id) {
    const target = id ?? order.current[order.current.length - 1]
    if (!target || !timers.current[target]) return false
    clearTimeout(timers.current[target])
    forget(target)
    return true
  }

  function secondsLeft(id) {
    const p = pending[id]
    return p ? Math.max(0, Math.ceil((p.until - now) / 1000)) : 0
  }

  function fractionLeft(id) {
    const p = pending[id]
    return p ? Math.max(0, Math.min(1, (p.until - now) / COMMIT_DELAY_MS)) : 0
  }

  return { pending, schedule, cancel, secondsLeft, fractionLeft }
}

// Riga "Approvazione tra N s · Annulla" con barra (la barra sparisce con prefers-reduced-motion, resta il conto alla rovescia)
export function PendingBar({ label, seconds, fraction, onUndo }) {
  return (
    <div className="px-4 pb-3">
      <div className="flex items-center justify-between gap-2 text-[13px] text-neutral-900 dark:text-white">
        <span>{label} tra {seconds} s</span>
        <button type="button" onClick={onUndo} className={btnLink}>Annulla <Kbd>U</Kbd></button>
      </div>
      <div aria-hidden="true" className="h-1 mt-1.5 bg-neutral-300 dark:bg-neutral-700 motion-reduce:hidden">
        <i className="block h-full bg-[#00CFCF]" style={{ width: `${Math.round(fraction * 100)}%` }} />
      </div>
    </div>
  )
}
