'use client'
import { useState } from 'react'
import { AdminHeader, SectionTitle, TextField, btn, btnPrimary, mutedCls, ruleCls, errorCls } from '@/components/admin/parts'
import { useNotice, Notice, ConfirmDialog, sendJson } from '@/components/admin/ui'

const byOrder = (a, b) => a.order - b.order
const EMPTY = { name: '', role: '', email: '', order: 0 }

export default function CommitteePanel({ initialCommittee }) {
  const [items, setItems] = useState(initialCommittee)
  const [draft, setDraft] = useState(EMPTY)
  const [edit, setEdit] = useState(null) // { id, name, role, email, order } | null
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [confirm, setConfirm] = useState(null)
  const { notice, notify, close } = useNotice()

  const data = edit ?? draft
  const setData = edit ? setEdit : setDraft
  const set = (key) => (e) => setData(d => ({ ...d, [key]: e.target.value }))

  function startEdit(m) {
    setEdit({ id: m.id, name: m.name, role: m.role, email: m.email ?? '', order: m.order })
    setError('')
    document.getElementById('nuovo')?.scrollIntoView({ block: 'start' })
    setTimeout(() => document.getElementById('cm-name')?.focus(), 0)
  }

  async function submit(e) {
    e.preventDefault()
    setSaving(true); setError('')
    const body = { name: data.name, role: data.role, email: data.email || null, order: Number(data.order) }
    const r = edit ? await sendJson(`/api/admin/committee/${edit.id}`, 'PATCH', body) : await sendJson('/api/admin/committee', 'POST', body)
    setSaving(false)
    if (!r.ok) { setError(r.error); return }
    setItems(list => (edit ? list.map(m => m.id === r.data.id ? r.data : m) : [...list, r.data]).sort(byOrder))
    if (edit) { setEdit(null); notify('ok', 'Membro salvato.') }
    else { setDraft(EMPTY); notify('ok', 'Membro aggiunto.') }
  }

  async function remove(item) {
    const r = await sendJson(`/api/admin/committee/${item.id}`, 'DELETE')
    if (!r.ok) { notify('error', `Membro non rimosso: ${r.error}`); return }
    setItems(list => list.filter(x => x.id !== item.id))
    if (edit?.id === item.id) setEdit(null)
    notify('ok', `${item.name} rimosso dal comitato.`)
  }

  return (
    <>
      <AdminHeader title="Comitato" />
      <Notice notice={notice} onClose={close} />
      <ConfirmDialog confirm={confirm} onClose={() => setConfirm(null)} />
      <div className="px-4 sm:px-8 py-8 grid gap-10 lg:grid-cols-[minmax(0,1fr)_380px] items-start">
        <section aria-labelledby="h-membri">
          <SectionTitle id="h-membri">Membri ({items.length})</SectionTitle>
          {items.length === 0 ? (
            <p className="text-[15px]">Nessun membro nel comitato. Usa il modulo «Nuovo membro».</p>
          ) : (
            <ul className={`border-t ${ruleCls}`}>
              {items.map(m => (
                <li key={m.id} className={`flex flex-wrap items-center justify-between gap-4 py-3 border-b ${ruleCls}`}>
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-neutral-900 dark:text-white"><span className={mutedCls}>{m.order} · </span>{m.name}</p>
                    <p className={`text-[13px] break-all ${mutedCls}`}>{m.role}{m.email ? ` · ${m.email}` : ''}</p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" className={btn} onClick={() => startEdit(m)} aria-label={`Modifica ${m.name}`}>Modifica</button>
                    <button type="button" className={btn} aria-label={`Rimuovi ${m.name}`}
                      onClick={() => setConfirm({ title: `Rimuovere ${m.name} dal comitato?`, message: 'Sparirà dalla pagina Associazione. Per ripristinarlo serve un intervento sul database.', confirmLabel: 'Rimuovi membro', onConfirm: () => remove(m) })}>
                      Rimuovi
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section id="nuovo" aria-labelledby="h-nuovo" className="lg:sticky lg:top-20 border-2 border-neutral-900 dark:border-white p-5 scroll-mt-20">
          <SectionTitle id="h-nuovo">{edit ? 'Modifica membro' : 'Nuovo membro'}</SectionTitle>
          <form onSubmit={submit} className="space-y-4">
            <TextField id="cm-name" label="Nome" required value={data.name} onChange={set('name')} hint="Es. Mario Rossi" />
            <TextField id="cm-role" label="Carica" required value={data.role} onChange={set('role')} hint="Es. Presidente" />
            <TextField id="cm-email" label="Email" type="email" value={data.email} onChange={set('email')} hint="Facoltativa" />
            <TextField id="cm-order" label="Ordine" type="number" min={0} value={data.order} onChange={set('order')} hint="Numero più basso = più in alto" />
            {error && <p role="alert" className={errorCls}>{error}</p>}
            <div className="flex flex-wrap gap-3">
              <button type="submit" disabled={saving} className={btnPrimary}>{saving ? 'Salvataggio…' : edit ? 'Salva modifiche' : 'Aggiungi membro'}</button>
              {edit && <button type="button" className={btn} onClick={() => { setEdit(null); setError('') }}>Annulla modifica</button>}
            </div>
          </form>
        </section>
      </div>
    </>
  )
}
