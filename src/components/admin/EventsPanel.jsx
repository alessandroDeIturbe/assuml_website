'use client'
import { useState } from 'react'
import { AdminHeader, SectionTitle, SearchBox, TextField, TextArea, Tag, btn, btnPrimary, hintCls, mutedCls, ruleCls, errorCls } from '@/components/admin/parts'
import { useNotice, Notice, ConfirmDialog, sendJson } from '@/components/admin/ui'
import { matches } from '@/lib/adminutil.mjs'

const byDate = (a, b) => new Date(a.date) - new Date(b.date)
const EMPTY = { title: '', tipo: 'Evento', luogo: '', date: '', description: '' }

export default function EventsPanel({ initialEvents, now }) {
  const [items, setItems] = useState(initialEvents)
  const [form, setForm] = useState(EMPTY)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [q, setQ] = useState('')
  const [confirm, setConfirm] = useState(null)
  const { notice, notify, close } = useNotice()
  const set = (key) => (e) => setForm(f => ({ ...f, [key]: e.target.value }))

  async function add(e) {
    e.preventDefault()
    setSaving(true); setError('')
    const r = await sendJson('/api/admin/events', 'POST', { title: form.title, tipo: form.tipo, luogo: form.luogo, date: form.date, description: form.description })
    setSaving(false)
    if (!r.ok) { setError(r.error); return }
    setItems(list => [...list, r.data].sort(byDate))
    setForm(f => ({ ...EMPTY, tipo: f.tipo }))
    notify('ok', 'Evento aggiunto.')
  }

  async function remove(item) {
    const r = await sendJson(`/api/admin/events/${item.id}`, 'DELETE')
    if (!r.ok) { notify('error', `Evento non rimosso: ${r.error}`); return }
    setItems(list => list.filter(x => x.id !== item.id))
    notify('ok', `Evento «${item.title}» rimosso.`)
  }

  const shown = items.filter(ev => matches(q, ev.title, ev.tipo, ev.luogo))

  return (
    <>
      <AdminHeader title="Eventi" />
      <Notice notice={notice} onClose={close} />
      <ConfirmDialog confirm={confirm} onClose={() => setConfirm(null)} />
      <div className="px-4 sm:px-8 py-8 grid gap-10 lg:grid-cols-[minmax(0,1fr)_380px] items-start">
        <section aria-labelledby="h-eventi">
          <SectionTitle id="h-eventi">Eventi pubblicati ({items.length})</SectionTitle>
          {items.length > 5 && <SearchBox id="ev-search" label="Cerca per titolo, tipo o luogo" value={q} onChange={setQ} />}
          <p className={`mb-3 ${hintCls}`}>Gli eventi non si possono ancora modificare: per correggerne uno rimuovilo e crealo di nuovo.</p>
          {items.length === 0 ? (
            <p className="text-[15px]">Nessun evento pubblicato. Usa il modulo «Nuovo evento».</p>
          ) : shown.length === 0 ? (
            <p className="text-[15px]">Nessun evento corrisponde a «{q}».</p>
          ) : (
            <ul className={`border-t ${ruleCls}`}>
              {shown.map(ev => (
                <li key={ev.id} className={`flex flex-wrap items-center justify-between gap-4 py-3 border-b ${ruleCls}`}>
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-neutral-900 dark:text-white">{ev.title} {new Date(ev.date).getTime() < now && <Tag kind="plain">Passato</Tag>}</p>
                    <p className={`text-[13px] ${mutedCls}`}>{new Date(ev.date).toLocaleString('it-IT', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Europe/Zurich' })} · {ev.tipo ?? 'Evento'} · {ev.luogo ?? 'luogo non indicato'}</p>
                  </div>
                  <button type="button" className={btn} aria-label={`Rimuovi l'evento ${ev.title}`}
                    onClick={() => setConfirm({ title: `Rimuovere l'evento «${ev.title}»?`, message: 'Sparirà dalla pagina Eventi. Per ripristinarlo serve un intervento sul database.', confirmLabel: 'Rimuovi evento', onConfirm: () => remove(ev) })}>
                    Rimuovi
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section id="nuovo" aria-labelledby="h-nuovo" className="lg:sticky lg:top-20 border-2 border-neutral-900 dark:border-white p-5 scroll-mt-20">
          <SectionTitle id="h-nuovo">Nuovo evento</SectionTitle>
          <form onSubmit={add} className="space-y-4">
            <TextField id="ev-title" label="Titolo" required value={form.title} onChange={set('title')} hint="Es. Masterclass di composizione" />
            <TextField id="ev-date" label="Data e ora" required type="datetime-local" value={form.date} onChange={set('date')} />
            <TextField id="ev-tipo" label="Tipo" value={form.tipo} onChange={set('tipo')} hint="Concerto, Masterclass, Festival…" />
            <TextField id="ev-luogo" label="Luogo" value={form.luogo} onChange={set('luogo')} hint="Es. Conservatorio della Svizzera italiana" />
            <TextArea id="ev-desc" label="Descrizione" rows={3} value={form.description} onChange={set('description')} />
            {error && <p role="alert" className={errorCls}>{error}</p>}
            <button type="submit" disabled={saving} className={btnPrimary}>{saving ? 'Salvataggio…' : 'Aggiungi evento'}</button>
          </form>
        </section>
      </div>
    </>
  )
}
