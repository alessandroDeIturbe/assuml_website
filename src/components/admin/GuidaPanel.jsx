'use client'
import { useState } from 'react'
import { AdminHeader, SectionTitle, SearchBox, TextField, TextArea, btn, btnPrimary, hintCls, mutedCls, ruleCls, errorCls } from '@/components/admin/parts'
import { useNotice, Notice, ConfirmDialog, sendJson } from '@/components/admin/ui'
import { matches } from '@/lib/adminutil.mjs'

const byOrder = (a, b) => a.order - b.order
const EMPTY = { titolo: '', corpo: '', order: 0 }

export default function GuidaPanel({ initialSections }) {
  const [items, setItems] = useState(initialSections)
  const [draft, setDraft] = useState(EMPTY)
  const [edit, setEdit] = useState(null) // { id, titolo, corpo, order } | null
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [q, setQ] = useState('')
  const [confirm, setConfirm] = useState(null)
  const { notice, notify, close } = useNotice()

  const data = edit ?? draft
  const setData = edit ? setEdit : setDraft
  const set = (key) => (e) => setData(d => ({ ...d, [key]: e.target.value }))

  function startEdit(s) {
    setEdit({ id: s.id, titolo: s.titolo, corpo: s.corpo, order: s.order })
    setError('')
    document.getElementById('nuovo')?.scrollIntoView({ block: 'start' })
    setTimeout(() => document.getElementById('gs-titolo')?.focus(), 0)
  }

  async function submit(e) {
    e.preventDefault()
    setSaving(true); setError('')
    const body = { titolo: data.titolo, corpo: data.corpo, order: Number(data.order) }
    const r = edit ? await sendJson(`/api/admin/guida/${edit.id}`, 'PATCH', body) : await sendJson('/api/admin/guida', 'POST', body)
    setSaving(false)
    if (!r.ok) { setError(r.error); return }
    setItems(list => (edit ? list.map(s => s.id === r.data.id ? r.data : s) : [...list, r.data]).sort(byOrder))
    if (edit) { setEdit(null); notify('ok', 'Sezione salvata.') }
    else { setDraft(EMPTY); notify('ok', 'Sezione aggiunta.') }
  }

  async function remove(item) {
    const r = await sendJson(`/api/admin/guida/${item.id}`, 'DELETE')
    if (!r.ok) { notify('error', `Sezione non rimossa: ${r.error}`); return }
    setItems(list => list.filter(x => x.id !== item.id))
    if (edit?.id === item.id) setEdit(null)
    notify('ok', `Sezione «${item.titolo}» rimossa.`)
  }

  const shown = items.filter(s => matches(q, s.titolo, s.corpo))

  return (
    <>
      <AdminHeader title="Guida studente" />
      <Notice notice={notice} onClose={close} />
      <ConfirmDialog confirm={confirm} onClose={() => setConfirm(null)} />
      <div className="px-4 sm:px-8 py-8 grid gap-10 lg:grid-cols-[minmax(0,1fr)_420px] items-start">
        <section aria-labelledby="h-sezioni">
          <SectionTitle id="h-sezioni">Sezioni ({items.length})</SectionTitle>
          {items.length > 5 && <SearchBox id="gs-search" label="Cerca nel titolo o nel testo" value={q} onChange={setQ} />}
          <p className={`mb-3 ${hintCls}`}>Se non c'è nessuna sezione, la pagina pubblica mostra il testo predefinito.</p>
          {items.length === 0 ? (
            <p className="text-[15px]">Nessuna sezione salvata: la guida usa il testo predefinito. Usa il modulo «Nuova sezione».</p>
          ) : shown.length === 0 ? (
            <p className="text-[15px]">Nessuna sezione corrisponde a «{q}».</p>
          ) : (
            <ul className={`border-t ${ruleCls}`}>
              {shown.map(s => (
                <li key={s.id} className={`flex flex-wrap items-start justify-between gap-4 py-3 border-b ${ruleCls}`}>
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-neutral-900 dark:text-white"><span className={mutedCls}>{s.order} · </span>{s.titolo}</p>
                    <p className={`text-[13px] line-clamp-2 ${mutedCls}`}>{s.corpo}</p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" className={btn} onClick={() => startEdit(s)} aria-label={`Modifica la sezione ${s.titolo}`}>Modifica</button>
                    <button type="button" className={btn} aria-label={`Rimuovi la sezione ${s.titolo}`}
                      onClick={() => setConfirm({ title: `Rimuovere la sezione «${s.titolo}»?`, message: 'Sparirà dalla guida. Per ripristinarla serve un intervento sul database.', confirmLabel: 'Rimuovi sezione', onConfirm: () => remove(s) })}>
                      Rimuovi
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section id="nuovo" aria-labelledby="h-nuovo" className="lg:sticky lg:top-20 border-2 border-neutral-900 dark:border-white p-5 scroll-mt-20">
          <SectionTitle id="h-nuovo">{edit ? 'Modifica sezione' : 'Nuova sezione'}</SectionTitle>
          <form onSubmit={submit} className="space-y-4">
            <TextField id="gs-titolo" label="Titolo" required value={data.titolo} onChange={set('titolo')} hint="Es. 7. Borse di mobilità" />
            <TextArea id="gs-corpo" label="Testo" required rows={8} value={data.corpo} onChange={set('corpo')} />
            <TextField id="gs-order" label="Ordine" type="number" min={0} value={data.order} onChange={set('order')} hint="Numero più basso = più in alto" />
            {error && <p role="alert" className={errorCls}>{error}</p>}
            <div className="flex flex-wrap gap-3">
              <button type="submit" disabled={saving} className={btnPrimary}>{saving ? 'Salvataggio…' : edit ? 'Salva modifiche' : 'Aggiungi sezione'}</button>
              {edit && <button type="button" className={btn} onClick={() => { setEdit(null); setError('') }}>Annulla modifica</button>}
            </div>
          </form>
        </section>
      </div>
    </>
  )
}
