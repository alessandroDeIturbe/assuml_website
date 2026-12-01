'use client'
import { useState, useEffect } from 'react'
import { AdminHeader, SectionTitle, SearchBox, TextField, TextArea, Tag, btn, btnPrimary, btnLink, labelCls, hintCls, mutedCls, ruleCls, focusRing, inputCls } from '@/components/admin/parts'
import { useNotice, Notice, sendJson } from '@/components/admin/ui'
import ImageField from '@/components/admin/ImageField'
import SortableList from '@/components/admin/SortableList'
import { matches } from '@/lib/adminutil.mjs'
import { KINDS, normalize, toForm, toBody, imageUrl, initials } from '@/lib/collections.mjs'
import { ORDERABLE, mergeOrder, orderValues } from '@/lib/reorder.mjs'

const defaultStatus = (it) => (it.active ? ['ok', 'Sul sito'] : ['plain', 'Nascosto'])
const defaultLive = (it) => it.active
const SHOW = [['live', 'Sul sito'], ['hidden', 'Nascosti'], ['all', 'Tutti']]

// choices: opzioni dei campi di tipo 'choice' ([{ value, label }])
function Field({ f, kind, value, onChange, choices = [] }) {
  const id = `ca-${kind}-${f.k}`
  if (f.type === 'images' || f.type === 'image') return <ImageField id={id} label={f.label} hint={f.hint} value={value} max={f.type === 'image' ? 1 : f.count} onChange={onChange} />
  if (f.type === 'bool') return (
    <label className="min-h-11 flex items-center gap-3 text-[15px] font-semibold text-neutral-900 dark:text-white cursor-pointer">
      <input id={id} type="checkbox" checked={!!value} onChange={e => onChange(e.target.checked)} className="w-5 h-5 accent-neutral-900 dark:accent-white" />
      {f.label}
    </label>
  )
  if (f.type === 'choice') return (
    <div className="space-y-1">
      <label htmlFor={id} className={labelCls}>{f.label}</label>
      {f.hint && <p id={`${id}-hint`} className={hintCls}>{f.hint}</p>}
      <select id={id} value={value ?? ''} onChange={e => onChange(e.target.value)} aria-describedby={f.hint ? `${id}-hint` : undefined} className={inputCls}>
        <option value="">Nessuno</option>
        {choices.map(c => <option key={c.value} value={c.value}>{c.label}</option>)}
        {value && !choices.some(c => c.value === value) && <option value={value}>{value} (non più disponibile)</option>}
      </select>
    </div>
  )
  if (f.area) return <TextArea id={id} label={f.label} hint={f.hint} required={f.required} rows={f.rows ?? 4} maxLength={f.len} value={value} onChange={e => onChange(e.target.value)} />
  const type = { datetime: 'datetime-local', email: 'email', count: 'number' }[f.type] ?? 'text'
  return <TextField id={id} label={f.label} hint={f.hint} required={f.required} type={type} maxLength={f.type === 'tags' ? 300 : f.len} min={f.type === 'count' ? 0 : undefined} step={f.type === 'count' ? 1 : undefined}
    inputMode={f.type === 'cents' ? 'decimal' : f.type === 'count' ? 'numeric' : undefined} value={value} onChange={e => onChange(e.target.value)} />
}

// Elenco + editor delle voci di un tipo (KINDS in src/lib/collections.mjs). Nascondere è reversibile; nulla si cancella.
// I tipi riordinabili (ORDERABLE in src/lib/reorder.mjs) si riordinano trascinando: l'ordine si salva subito, a parte dal modulo.
// labels: { list, add, edit, create, created, saved, empty }
export default function CollectionAdmin({ kind, title, labels, initialItems, sort, describe, status = defaultStatus, isLive = defaultLive, publicHref = null, listHref = null, choices = {} }) {
  const spec = KINDS[kind]
  const orderable = Object.hasOwn(ORDERABLE, kind)
  const [items, setItems] = useState(() => [...initialItems].sort(sort))
  const [editId, setEditId] = useState(null)
  const [form, setForm] = useState(() => toForm(kind, {}))
  const [dirty, setDirty] = useState(false)
  const [busy, setBusy] = useState(false)
  const [moving, setMoving] = useState(false)
  const [q, setQ] = useState('')
  const [show, setShow] = useState('live')
  const { notice, notify, close } = useNotice()
  const set = (k) => (v) => { setForm(x => ({ ...x, [k]: v })); setDirty(true) }

  useEffect(() => {
    if (!dirty) return
    const warn = (e) => { e.preventDefault(); e.returnValue = '' }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  // apre una voce (o una nuova con item = null); force = scarta le modifiche senza chiedere
  function open(item, force = false) {
    if (dirty && !force && !window.confirm('Ci sono modifiche non salvate: scartarle?')) return
    setEditId(item?.id ?? null)
    setForm(toForm(kind, item ?? {}))
    setDirty(false)
    document.getElementById('ca-editor')?.scrollIntoView({ block: 'start' })
    setTimeout(() => document.getElementById(`ca-${kind}-${spec.fields[0].k}`)?.focus(), 0)
  }

  async function save(e) {
    e.preventDefault()
    const body = toBody(kind, form)
    const check = normalize(kind, body)
    if (!check.ok) { notify('error', check.error); return }
    setBusy(true)
    const r = editId ? await sendJson(`${spec.api}/${editId}`, 'PATCH', body) : await sendJson(spec.api, 'POST', body)
    setBusy(false)
    if (!r.ok) { notify('error', r.error); return }
    setItems(list => [...list.filter(x => x.id !== r.data.id), r.data].sort(sort))
    setEditId(r.data.id)
    setForm(toForm(kind, r.data))
    setDirty(false)
    notify('ok', editId ? labels.saved : labels.created)
  }

  // trascinamento nell'elenco filtrato: le voci visibili si scambiano tra i loro posti, l'ordine completo va al server
  async function reorder(next) {
    const before = items
    const ids = mergeOrder(items.map(x => x.id), next.map(x => x.id))
    const pos = new Map(orderValues(ids).map(v => [v.id, v.order]))
    setItems(list => list.map(x => ({ ...x, order: pos.get(x.id) ?? x.order })).sort(sort))
    setMoving(true)
    const r = await sendJson('/api/admin/reorder', 'PATCH', { kind, ids })
    setMoving(false)
    if (!r.ok) { setItems(before); notify('error', `Ordine non salvato: ${r.error}`); return }
    notify('ok', 'Ordine salvato: il sito lo mostra già.')
  }

  const counts = { live: items.filter(isLive).length, hidden: items.filter(it => !isLive(it)).length, all: items.length }
  const shown = items.filter(it => (show === 'all' || (show === 'live') === isLive(it)) && matches(q, it[spec.title], describe(it)))
  const editing = editId ? items.find(x => x.id === editId) ?? null : null
  const main = spec.fields.filter(f => !f.en)
  const en = spec.fields.filter(f => f.en)
  const thumb = (it) => { const v = it[spec.thumb]; return imageUrl(Array.isArray(v) ? v[0] : v) }
  const rowCls = (it) => `flex items-center gap-3 py-3 px-1 border-b ${ruleCls} ${it.id === editId ? 'bg-neutral-100 dark:bg-neutral-900' : 'bg-white dark:bg-[#121212]'}`

  function row(it, handle) {
    const [tk, tl] = status(it)
    const img = thumb(it)
    const name = it[spec.title]
    const current = it.id === editId
    return (
      <>
        {handle}
        {img
          ? <img src={img} alt="" className="w-14 h-14 shrink-0 object-cover bg-neutral-100 dark:bg-neutral-900" />
          : <span aria-hidden="true" className="w-14 h-14 shrink-0 flex items-center justify-center border-2 border-neutral-900 dark:border-white font-display font-extrabold text-neutral-900 dark:text-white">{initials(name)}</span>}
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-neutral-900 dark:text-white break-words">{name} <Tag kind={tk}>{tl}</Tag></p>
          <p className={`text-[13px] break-words ${mutedCls}`}>{describe(it)}</p>
        </div>
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" onClick={() => open(it)} aria-current={current ? 'true' : undefined} className={btn}>Modifica<span className="sr-only"> {name}</span></button>
          {publicHref && isLive(it) && <a href={publicHref(it)} target="_blank" rel="noopener noreferrer" className={btnLink}>Vedi ↗<span className="sr-only"> {name}</span></a>}
        </div>
      </>
    )
  }

  return (
    <>
      <AdminHeader title={title}>
        {listHref && <a href={listHref} target="_blank" rel="noopener noreferrer" className={btnLink}>Vedi la pagina pubblica ↗</a>}
      </AdminHeader>
      <Notice notice={notice} onClose={close} />
      <div className="px-4 sm:px-8 py-8 grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,460px)] items-start">
        <section aria-labelledby="ca-list" className="min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
            <SectionTitle id="ca-list">{labels.list}</SectionTitle>
            <button type="button" onClick={() => open(null)} className={btnPrimary}>{labels.add}</button>
          </div>
          <fieldset className="mb-3">
            <legend className="sr-only">Mostra</legend>
            <div className="flex flex-wrap gap-2">
              {SHOW.map(([k, l]) => (
                <label key={k} className="cursor-pointer">
                  <input type="radio" name={`ca-${kind}-show`} value={k} checked={show === k} onChange={() => setShow(k)} className="sr-only peer" />
                  <span className="min-h-11 px-3 inline-flex items-center border-2 border-neutral-300 dark:border-neutral-700 text-sm text-neutral-900 dark:text-white peer-checked:border-neutral-900 dark:peer-checked:border-white peer-checked:font-semibold peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-[#FF4D4D] peer-focus-visible:outline-offset-2">{l} ({counts[k]})</span>
                </label>
              ))}
            </div>
          </fieldset>
          {items.length > 5 && <SearchBox id={`ca-${kind}-q`} label="Cerca" value={q} onChange={setQ} />}
          {orderable && shown.length > 1 && <p className={`mb-2 ${hintCls}`}>Trascina con la maniglia per cambiare l'ordine sul sito (da tastiera: Tab sulla maniglia, spazio, frecce, spazio).</p>}
          {shown.length === 0 ? (
            <p className="text-[15px] text-neutral-900 dark:text-white">{items.length === 0 ? labels.empty : 'Nessuna voce corrisponde.'}</p>
          ) : orderable ? (
            <SortableList items={shown} getName={it => it[spec.title]} label={labels.list} onReorder={reorder} disabled={moving || shown.length < 2}
              className={`border-t ${ruleCls}`} itemClassName={rowCls} renderItem={(it, handle) => row(it, handle)} />
          ) : (
            <ul className={`border-t ${ruleCls}`}>
              {shown.map(it => <li key={it.id} className={rowCls(it)}>{row(it, null)}</li>)}
            </ul>
          )}
        </section>

        <section id="ca-editor" aria-labelledby="ca-edit" className="scroll-mt-20 border-2 border-neutral-900 dark:border-white">
          <form onSubmit={save} noValidate>
            <div className="p-5 space-y-4">
              <SectionTitle id="ca-edit">{editing ? `${labels.edit}: ${editing[spec.title]}` : labels.add.replace(/^\+\s*/, '')}</SectionTitle>
              {main.map(f => <Field key={f.k} f={f} kind={kind} value={form[f.k]} onChange={set(f.k)} choices={choices[f.k]} />)}
              {en.length > 0 && (
                <details className="border-t-2 border-neutral-900 dark:border-white pt-3">
                  <summary className={`min-h-11 flex items-center cursor-pointer font-semibold text-neutral-900 dark:text-white ${focusRing}`}>Versione inglese (facoltativa)</summary>
                  <p className={`mb-3 ${hintCls}`}>Un campo vuoto mostra il testo italiano anche sul sito in inglese.</p>
                  <div className="space-y-4">
                    {en.map(f => <Field key={f.k} f={f} kind={kind} value={form[f.k]} onChange={set(f.k)} />)}
                  </div>
                </details>
              )}
            </div>
            <div className="sticky bottom-0 px-5 py-4 bg-white dark:bg-[#121212] border-t-2 border-neutral-900 dark:border-white flex flex-wrap items-center gap-3">
              <button type="submit" disabled={busy} className={btnPrimary}>{busy ? 'Salvataggio…' : editing ? 'Salva' : labels.create}</button>
              {(editing || dirty) && <button type="button" disabled={busy} onClick={() => open(editing, true)} className={btn}>Annulla modifiche</button>}
              <span role="status" className={hintCls}>{dirty ? 'Modifiche non salvate' : editing ? 'Tutto salvato' : ''}</span>
            </div>
          </form>
        </section>
      </div>
    </>
  )
}
