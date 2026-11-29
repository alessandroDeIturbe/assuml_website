'use client'
import { useState } from 'react'
import { AdminHeader, SectionTitle, SearchBox, TextField, btn, btnPrimary, hintCls, mutedCls, ruleCls, errorCls } from '@/components/admin/parts'
import { useNotice, Notice, ConfirmDialog, sendJson } from '@/components/admin/ui'
import { matches } from '@/lib/adminutil.mjs'

export default function ConvenzioniPanel({ initialConvenzioni }) {
  const [items, setItems] = useState(initialConvenzioni)
  const [title, setTitle] = useState('')
  const [subtitle, setSubtitle] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [q, setQ] = useState('')
  const [confirm, setConfirm] = useState(null)
  const { notice, notify, close } = useNotice()

  async function add(e) {
    e.preventDefault()
    setSaving(true); setError('')
    const r = await sendJson('/api/admin/convenzioni', 'POST', { title, subtitle })
    setSaving(false)
    if (!r.ok) { setError(r.error); return }
    setItems(list => [r.data, ...list])
    setTitle(''); setSubtitle('')
    notify('ok', 'Convenzione aggiunta.')
  }

  async function remove(item) {
    const r = await sendJson(`/api/admin/convenzioni/${item.id}`, 'DELETE')
    if (!r.ok) { notify('error', `Convenzione non rimossa: ${r.error}`); return }
    setItems(list => list.filter(x => x.id !== item.id))
    notify('ok', `Convenzione «${item.title}» rimossa.`)
  }

  const shown = items.filter(c => matches(q, c.title, c.subtitle))

  return (
    <>
      <AdminHeader title="Convenzioni" />
      <Notice notice={notice} onClose={close} />
      <ConfirmDialog confirm={confirm} onClose={() => setConfirm(null)} />
      <div className="px-4 sm:px-8 py-8 grid gap-10 lg:grid-cols-[minmax(0,1fr)_380px] items-start">
        <section aria-labelledby="h-conv">
          <SectionTitle id="h-conv">Convenzioni attive ({items.length})</SectionTitle>
          {items.length > 5 && <SearchBox id="cv-search" label="Cerca per titolo o sottotitolo" value={q} onChange={setQ} />}
          <p className={`mb-3 ${hintCls}`}>Le convenzioni non si possono ancora modificare e le foto non si caricano da qui: serve un intervento tecnico.</p>
          {items.length === 0 ? (
            <p className="text-[15px]">Nessuna convenzione attiva. Usa il modulo «Nuova convenzione».</p>
          ) : shown.length === 0 ? (
            <p className="text-[15px]">Nessuna convenzione corrisponde a «{q}».</p>
          ) : (
            <ul className={`border-t ${ruleCls}`}>
              {shown.map(c => (
                <li key={c.id} className={`flex flex-wrap items-center justify-between gap-4 py-3 border-b ${ruleCls}`}>
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-neutral-900 dark:text-white">{c.title}</p>
                    <p className={`text-[13px] ${mutedCls}`}>{c.subtitle || 'senza sottotitolo'} · Foto: {c.imageKey ? 'sì' : 'no'}</p>
                  </div>
                  <button type="button" className={btn} aria-label={`Rimuovi la convenzione ${c.title}`}
                    onClick={() => setConfirm({ title: `Rimuovere la convenzione «${c.title}»?`, message: 'Sparirà dalla pagina Convenzioni. Per ripristinarla serve un intervento sul database.', confirmLabel: 'Rimuovi convenzione', onConfirm: () => remove(c) })}>
                    Rimuovi
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section id="nuovo" aria-labelledby="h-nuovo" className="lg:sticky lg:top-20 border-2 border-neutral-900 dark:border-white p-5 scroll-mt-20">
          <SectionTitle id="h-nuovo">Nuova convenzione</SectionTitle>
          <form onSubmit={add} className="space-y-4">
            <TextField id="cv-title" label="Titolo" required value={title} onChange={e => setTitle(e.target.value)} hint="Es. Libreria Melisa" />
            <TextField id="cv-sub" label="Sottotitolo" value={subtitle} onChange={e => setSubtitle(e.target.value)} hint="Es. Sconto 15% su tutto" />
            {error && <p role="alert" className={errorCls}>{error}</p>}
            <button type="submit" disabled={saving} className={btnPrimary}>{saving ? 'Salvataggio…' : 'Aggiungi convenzione'}</button>
          </form>
        </section>
      </div>
    </>
  )
}
