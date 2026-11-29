'use client'
import { useState, useEffect, useCallback, useRef } from 'react'
import { consoleLink } from '@/lib/consolelink'
import { AdminHeader, btn, btnPrimary, btnLink, chip, inputCls, labelCls, hintCls, mutedCls, ruleCls, errorCls } from '@/components/admin/parts'
import { sendJson } from '@/components/admin/ui'
import { formatSize } from '@/lib/adminutil.mjs'

// nessun default: la console dello storage è solo locale; il link compare solo se NEXT_PUBLIC_MINIO_CONSOLE è un URL esplicito raggiungibile da remoto
const MINIO_CONSOLE = consoleLink(process.env.NEXT_PUBLIC_MINIO_CONSOLE)
const QUICK = [{ label: 'Tutto', prefix: '' }, { label: 'Appunti', prefix: 'notes/' }, { label: 'Ricevute', prefix: 'payment-receipts/' }]
const LIMIT = 500

export default function StoragePanel() {
  const [prefix, setPrefix] = useState('')
  const [files, setFiles] = useState(null)
  const [status, setStatus] = useState('loading') // loading | idle | error
  const [error, setError] = useState('')
  const seq = useRef(0)

  const load = useCallback(async (p) => {
    const n = ++seq.current
    setStatus('loading'); setError('')
    const r = await sendJson(`/api/admin/storage?prefix=${encodeURIComponent(p)}`, 'GET')
    if (n !== seq.current) return
    if (!r.ok || !Array.isArray(r.data)) { setStatus('error'); setError(r.error ?? 'Risposta non valida dallo storage'); return }
    setFiles(r.data)
    setStatus('idle')
  }, [])

  useEffect(() => { load('') }, [load])

  // Download same-origin autenticato: nessun URL S3 arriva al browser
  async function download(key) {
    try {
      const res = await fetch(`/api/admin/storage/download?key=${encodeURIComponent(key)}`)
      if (!res.ok) throw new Error((await res.json().catch(() => ({})))?.error ?? `Errore ${res.status}`)
      const url = URL.createObjectURL(await res.blob())
      const a = Object.assign(document.createElement('a'), { href: url, download: key.split('/').pop() || 'file' })
      document.body.appendChild(a); a.click(); a.remove()
      setTimeout(() => URL.revokeObjectURL(url), 10000)
    } catch (e) {
      setStatus('error'); setError(e.message ?? 'Errore download')
    }
  }

  function pick(p) { setPrefix(p); load(p) }

  return (
    <>
      <AdminHeader title="Storage">
        {MINIO_CONSOLE
          ? <a href={MINIO_CONSOLE} target="_blank" rel="noopener noreferrer" className={btnLink}>Apri la console dello storage ↗</a>
          : <a href="/admin/storage-console" target="_blank" rel="noopener noreferrer" className={btnLink}>Apri console dello storage ↗<span className="sr-only"> (nuova scheda; funziona solo dal Mac dove gira il sito)</span></a>}
      </AdminHeader>
      <p className={`px-4 sm:px-8 pt-4 ${hintCls}`}>La console dello storage si apre solo dal browser del Mac dove gira lo stack e chiede le credenziali di amministratore; da remoto la pagina spiega perché non è disponibile.</p>
      <div className="px-4 sm:px-8 py-8 space-y-4">
        <form onSubmit={e => { e.preventDefault(); load(prefix) }} className="flex flex-wrap items-end gap-3">
          <div className="flex-1 min-w-[16rem] max-w-xl">
            <label htmlFor="storage-prefix" className={labelCls}>Prefisso dei file</label>
            <input id="storage-prefix" type="text" value={prefix} onChange={e => setPrefix(e.target.value)} placeholder="es. notes/" className={`mt-1 ${inputCls}`} />
          </div>
          <button type="submit" disabled={status === 'loading'} className={btnPrimary}>{status === 'loading' ? 'Caricamento…' : 'Mostra'}</button>
        </form>
        <div role="group" aria-label="Prefissi rapidi" className="flex flex-wrap gap-2">
          {QUICK.map(x => <button key={x.label} type="button" className={chip} aria-pressed={prefix === x.prefix} onClick={() => pick(x.prefix)}>{x.label}</button>)}
        </div>

        {status === 'error' && (
          <div role="alert" className="space-y-2">
            <p className={errorCls}>{error}</p>
            <p className={hintCls}>Se lo storage non risponde, riprova tra poco; se persiste controlla lo stato dei servizi sul server.</p>
          </div>
        )}
        {status === 'loading' && files === null && <p className={`text-sm ${mutedCls}`}>Caricamento dell'elenco…</p>}

        {Array.isArray(files) && (
          <div>
            <p role="status" className={`mb-2 text-[13px] ${mutedCls}`}>
              {files.length} oggetti{prefix ? ` con prefisso «${prefix}»` : ''}{files.length >= LIMIT ? ` · Mostrati i primi ${LIMIT}: restringi il prefisso.` : ''}
            </p>
            {files.length === 0 ? (
              <p className="text-[15px]">Nessun file con questo prefisso.</p>
            ) : (
              <ul className={`border-t ${ruleCls}`}>
                {files.map(f => (
                  <li key={f.key} className={`flex flex-wrap items-center justify-between gap-4 py-2.5 border-b ${ruleCls}`}>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm text-neutral-900 dark:text-white break-all">{f.key}</p>
                      <p className={`text-[13px] ${mutedCls}`}>{formatSize(f.size)}{f.lastModified ? ` · ${new Date(f.lastModified).toLocaleDateString('it-IT')}` : ''}</p>
                    </div>
                    <button type="button" onClick={() => download(f.key)} className={btn} aria-label={`Scarica ${f.key}`}>Scarica</button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
    </>
  )
}
