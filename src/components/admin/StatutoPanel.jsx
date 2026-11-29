'use client'
import { useState, useRef } from 'react'
import { AdminHeader, SectionTitle, Tag, btn, btnPrimary, btnLink, inputCls, labelCls, hintCls, mutedCls, ruleCls, errorCls } from '@/components/admin/parts'
import { useNotice, Notice, ConfirmDialog, sendJson } from '@/components/admin/ui'
import { formatSize } from '@/lib/adminutil.mjs'
import { MAX_STATUTO_BYTES, STATUTO_FALLBACK } from '@/lib/statuto.mjs'

const when = (iso) => new Date(iso).toLocaleString('it-IT', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Zurich' })

export default function StatutoPanel({ initialState, initialUpdatedAt }) {
  const [state, setState] = useState(initialState)
  const [updatedAt, setUpdatedAt] = useState(initialUpdatedAt)
  const [file, setFile] = useState(null)
  const [fileError, setFileError] = useState('')
  const [busy, setBusy] = useState(false)
  const [confirm, setConfirm] = useState(null)
  const { notice, notify, close } = useNotice()
  const inputRef = useRef(null)
  const current = state.versions.find(v => v.key === state.current) ?? null

  function pick(e) {
    const f = e.target.files?.[0] ?? null
    setFileError('')
    if (f && f.type && f.type !== 'application/pdf') { setFile(null); setFileError('Scegli un file PDF.'); return }
    if (f && f.size > MAX_STATUTO_BYTES) { setFile(null); setFileError('Il file supera 10 MB.'); return }
    setFile(f)
  }

  // corpo grezzo: il server controlla tipo, dimensione e magic bytes senza tenere un modulo multipart in memoria
  async function upload(e) {
    e.preventDefault()
    if (!file) { setFileError('Scegli il PDF da caricare.'); inputRef.current?.focus(); return }
    setBusy(true)
    const res = await fetch('/api/admin/statuto', {
      method: 'POST',
      headers: { 'Content-Type': 'application/pdf', 'x-file-name': encodeURIComponent(file.name), 'x-expected-updated-at': updatedAt },
      body: file,
    }).catch(() => null)
    setBusy(false)
    if (!res) { notify('error', 'Rete non disponibile: statuto non caricato. Riprova.'); return }
    const data = await res.json().catch(() => ({}))
    if (!res.ok) { notify('error', data.error ?? `Caricamento non riuscito (${res.status}).`); return }
    setState(data.state)
    setUpdatedAt(data.updatedAt)
    setFile(null)
    if (inputRef.current) inputRef.current.value = ''
    notify('ok', 'Nuova versione caricata: ora è quella pubblicata.')
  }

  async function makeCurrent(key) {
    const r = await sendJson('/api/admin/statuto', 'PATCH', { key, expectedUpdatedAt: updatedAt })
    if (!r.ok) { notify('error', r.error); return }
    setState(r.data.state)
    setUpdatedAt(r.data.updatedAt)
    notify('ok', 'Versione pubblicata cambiata: la pagina Associazione scarica questa.')
  }

  // download same-origin autenticato (rotta esistente dello storage)
  async function download(v) {
    try {
      const res = await fetch(`/api/admin/storage/download?key=${encodeURIComponent(v.key)}`)
      if (!res.ok) throw new Error((await res.json().catch(() => ({})))?.error ?? `Errore ${res.status}`)
      const url = URL.createObjectURL(new Blob([await res.blob()], { type: 'application/pdf' }))
      const a = Object.assign(document.createElement('a'), { href: url, download: v.name })
      document.body.appendChild(a); a.click(); a.remove()
      setTimeout(() => URL.revokeObjectURL(url), 10000)
    } catch (err) {
      notify('error', `Download non riuscito: ${err.message}`)
    }
  }

  return (
    <>
      <AdminHeader title="Statuto">
        <a href="/associazione" target="_blank" rel="noopener noreferrer" className={btnLink}>Vedi la pagina pubblica ↗</a>
      </AdminHeader>
      <Notice notice={notice} onClose={close} />
      <ConfirmDialog confirm={confirm} onClose={() => setConfirm(null)} />
      <div className="px-4 sm:px-8 py-8 space-y-10 max-w-3xl">
        <section aria-labelledby="st-cur">
          <SectionTitle id="st-cur">Versione pubblicata</SectionTitle>
          {current ? (
            <div className="space-y-3">
              <dl className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1 text-sm">
                <dt className={mutedCls}>File</dt><dd className="break-words">{current.name}</dd>
                <dt className={mutedCls}>Caricato</dt><dd>{when(current.uploadedAt)} · {current.uploadedBy}</dd>
                <dt className={mutedCls}>Dimensione</dt><dd>{formatSize(current.size)}</dd>
                <dt className={mutedCls}>Impronta</dt><dd><code>{current.sha256.slice(0, 12)}</code> (SHA-256)</dd>
              </dl>
              <button type="button" onClick={() => download(current)} className={btn}>Scarica la versione pubblicata</button>
            </div>
          ) : (
            <p className="text-[15px]">Nessuna versione caricata: la pagina pubblica usa ancora il PDF storico (<a href={STATUTO_FALLBACK} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">apri</a>).</p>
          )}
        </section>

        <section aria-labelledby="st-up">
          <SectionTitle id="st-up">Carica una nuova versione</SectionTitle>
          <form onSubmit={upload} noValidate className="space-y-3">
            <label htmlFor="st-file" className={labelCls}>File PDF (massimo 10 MB)</label>
            <p id="st-hint" className={hintCls}>La nuova versione diventa subito quella pubblicata. Le precedenti restano nello storico e si possono ripristinare.</p>
            <input id="st-file" ref={inputRef} type="file" accept="application/pdf,.pdf" onChange={pick}
              aria-describedby={fileError ? 'st-hint st-err' : 'st-hint'} aria-invalid={fileError ? true : undefined}
              className={`${inputCls} file:mr-3 file:border-0 file:bg-neutral-900 file:text-white dark:file:bg-white dark:file:text-neutral-900 file:px-3 file:py-1`} />
            {fileError && <p id="st-err" role="alert" className={errorCls}>{fileError}</p>}
            {file && <p className={hintCls}>{file.name} · {formatSize(file.size)}</p>}
            <button type="submit" disabled={busy} className={btnPrimary}>{busy ? 'Caricamento…' : 'Carica e pubblica'}</button>
          </form>
        </section>

        <section aria-labelledby="st-hist">
          <SectionTitle id="st-hist">Storico delle versioni</SectionTitle>
          {state.versions.length === 0 ? (
            <p className="text-[15px]">Nessuna versione nello storico.</p>
          ) : (
            <ul className={`border-t ${ruleCls}`}>
              {state.versions.map(v => (
                <li key={v.key} className={`flex flex-wrap items-center justify-between gap-3 py-3 border-b ${ruleCls}`}>
                  <div className="min-w-0">
                    <p className="font-semibold text-neutral-900 dark:text-white break-words">{v.name} {v.key === state.current && <Tag kind="ok">Pubblicata</Tag>}</p>
                    <p className={`text-[13px] ${mutedCls}`}>{when(v.uploadedAt)} · {v.uploadedBy} · {formatSize(v.size)} · {v.sha256.slice(0, 12)}</p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" onClick={() => download(v)} className={btn}>Scarica<span className="sr-only"> {v.name} del {when(v.uploadedAt)}</span></button>
                    {v.key !== state.current && (
                      <button type="button" className={btn}
                        onClick={() => setConfirm({ title: 'Cambiare la versione pubblicata?', message: `La pagina Associazione scaricherà «${v.name}» del ${when(v.uploadedAt)}. Nessun file viene cancellato.`, confirmLabel: 'Imposta come attuale', onConfirm: () => makeCurrent(v.key) })}>
                        Imposta come attuale<span className="sr-only"> ({v.name} del {when(v.uploadedAt)})</span>
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  )
}
