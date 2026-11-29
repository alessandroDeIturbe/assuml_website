'use client'
import { useState, useEffect } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { AdminHeader, SectionTitle, TextField, TextArea, btn, btnPrimary, btnLink, labelCls, hintCls, ruleCls, errorCls } from '@/components/admin/parts'
import { useNotice, Notice, ConfirmDialog, sendJson } from '@/components/admin/ui'
import { slugify, slugError, normalizeProject, TONES } from '@/lib/projects.mjs'
import { SPECTRUM } from '@/lib/spectrum'

// Nuovo progetto: lo slug segue il nome finché non lo si modifica a mano
export function NewProjectForm() {
  const router = useRouter()
  const [name, setName] = useState('')
  const [slug, setSlug] = useState('')
  const [touched, setTouched] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const shownSlug = touched ? slug : slugify(name)

  async function submit(e) {
    e.preventDefault()
    if (!name.trim()) { setError('Scrivi il nome del progetto.'); return }
    const bad = slugError(shownSlug)
    if (bad) { setError(bad); return }
    setBusy(true)
    setError('')
    const r = await sendJson('/api/admin/projects', 'POST', { name: name.trim(), slug: shownSlug })
    setBusy(false)
    if (!r.ok) { setError(r.error); return }
    router.push(`/admin/progetti/${r.data.slug}`)
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-4 max-w-xl">
      <TextField id="np-name" label="Nome del progetto" required maxLength={120} value={name} onChange={e => setName(e.target.value)} />
      <TextField id="np-slug" label="Indirizzo della pagina (slug)" maxLength={40} value={shownSlug}
        hint={`La pagina sarà /progetti/${shownSlug || '…'}. Da 2 a 40 caratteri: lettere minuscole, numeri e trattino.`}
        onChange={e => { setTouched(true); setSlug(e.target.value.toLowerCase()) }} />
      {error && <p role="alert" className={errorCls}>{error}</p>}
      <button type="submit" disabled={busy} className={btnPrimary}>{busy ? 'Creazione…' : 'Crea progetto'}</button>
    </form>
  )
}

// Elenco ripetibile (sezioni, appuntamenti, partner, link) con aggiungi, sposta e togli
function Rows({ id, title, hint, items, fields, max, blank, addLabel, onChange }) {
  const set = (i, k, v) => onChange(items.map((it, j) => (j === i ? { ...it, [k]: v } : it)))
  const move = (i, d) => {
    const j = i + d
    if (j < 0 || j >= items.length) return
    const n = [...items]
    ;[n[i], n[j]] = [n[j], n[i]]
    onChange(n)
  }
  return (
    <fieldset className="border-t-2 border-neutral-900 dark:border-white pt-4 space-y-4">
      <legend className="pr-2 font-display text-xl font-extrabold text-neutral-900 dark:text-white">{title}</legend>
      {hint && <p className={hintCls}>{hint}</p>}
      {items.map((it, i) => (
        <div key={i} className={`border ${ruleCls} p-4 space-y-3`}>
          <p className="text-sm font-semibold text-neutral-900 dark:text-white">{title} · {i + 1}</p>
          {fields.map(f => f.area
            ? <TextArea key={f.k} id={`${id}-${i}-${f.k}`} label={f.label} rows={f.rows ?? 4} maxLength={f.max} value={it[f.k] ?? ''} onChange={e => set(i, f.k, e.target.value)} />
            : <TextField key={f.k} id={`${id}-${i}-${f.k}`} label={f.label} hint={f.hint} type={f.type ?? 'text'} maxLength={f.max} value={it[f.k] ?? ''} onChange={e => set(i, f.k, e.target.value)} />)}
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => move(i, -1)} disabled={i === 0} className={btn}>↑ Su<span className="sr-only"> ({title} {i + 1})</span></button>
            <button type="button" onClick={() => move(i, 1)} disabled={i === items.length - 1} className={btn}>↓ Giù<span className="sr-only"> ({title} {i + 1})</span></button>
            <button type="button" onClick={() => onChange(items.filter((_, j) => j !== i))} className={btn}>Togli<span className="sr-only"> ({title} {i + 1})</span></button>
          </div>
        </div>
      ))}
      <button type="button" onClick={() => onChange([...items, { ...blank }])} disabled={items.length >= max} className={btn}>{addLabel}</button>
    </fieldset>
  )
}

// Editor di un progetto generico. Salvataggio con controllo di versione; "Archivia" al posto di eliminare.
export function ProjectForm({ slug, initial, initialUpdatedAt }) {
  const [p, setP] = useState(initial)
  const [updatedAt, setUpdatedAt] = useState(initialUpdatedAt)
  const [dirty, setDirty] = useState(false)
  const [busy, setBusy] = useState(false)
  const [confirm, setConfirm] = useState(null)
  const { notice, notify, close } = useNotice()
  const set = (k, v) => { setP(x => ({ ...x, [k]: v })); setDirty(true) }
  const live = p.published && !p.archived

  useEffect(() => {
    if (!dirty) return
    const warn = (e) => { e.preventDefault(); e.returnValue = '' }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  async function save(next, okMsg) {
    const check = normalizeProject(next)
    if (!check.ok) { notify('error', check.error); return }
    setBusy(true)
    const r = await sendJson(`/api/admin/projects/${slug}`, 'PATCH', { content: next, expectedUpdatedAt: updatedAt })
    setBusy(false)
    if (!r.ok) { notify('error', r.error); return }
    setP(r.data.content)
    setUpdatedAt(r.data.updatedAt)
    setDirty(false)
    notify('ok', okMsg)
  }

  function submit(e) {
    e.preventDefault()
    save(p, live ? 'Progetto salvato: la pagina pubblica è aggiornata.' : 'Bozza salvata.')
  }

  return (
    <>
      <AdminHeader title={p.name || slug}>
        <Link href="/admin/progetti" className={btnLink}>← Progetti</Link>
        {live && <a href={`/progetti/${slug}`} target="_blank" rel="noopener noreferrer" className={btnLink}>Vedi la pagina ↗</a>}
      </AdminHeader>
      <Notice notice={notice} onClose={close} />
      <ConfirmDialog confirm={confirm} onClose={() => setConfirm(null)} />
      <form onSubmit={submit} noValidate className="px-4 sm:px-8 pt-8 max-w-3xl space-y-10">
        <section aria-labelledby="pf-base" className="space-y-4">
          <SectionTitle id="pf-base">Contenuto principale</SectionTitle>
          <TextField id="pf-name" label="Titolo" required maxLength={120} value={p.name} onChange={e => set('name', e.target.value)} />
          <TextField id="pf-sub" label="Sottotitolo" maxLength={200} value={p.subtitle} onChange={e => set('subtitle', e.target.value)} />
          <TextArea id="pf-desc" label="Descrizione" hint="Testo introduttivo della pagina. Gli a capo restano." rows={6} maxLength={5000} value={p.description} onChange={e => set('description', e.target.value)} />
          <details className="border-t-2 border-neutral-900 dark:border-white pt-3">
            <summary className="min-h-11 flex items-center cursor-pointer font-semibold text-neutral-900 dark:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FF4D4D] focus-visible:outline-offset-2">Versione inglese (facoltativa)</summary>
            <p className={`mb-3 ${hintCls}`}>Un campo vuoto mostra il testo italiano anche sul sito in inglese. Sezioni, appuntamenti e partner restano in italiano.</p>
            <div className="space-y-4">
              <TextField id="pf-name-en" label="Titolo in inglese" maxLength={120} value={p.name_en ?? ''} onChange={e => set('name_en', e.target.value)} />
              <TextField id="pf-sub-en" label="Sottotitolo in inglese" maxLength={200} value={p.subtitle_en ?? ''} onChange={e => set('subtitle_en', e.target.value)} />
              <TextArea id="pf-desc-en" label="Descrizione in inglese" rows={6} maxLength={5000} value={p.description_en ?? ''} onChange={e => set('description_en', e.target.value)} />
            </div>
          </details>
        </section>

        <section aria-labelledby="pf-look" className="space-y-4">
          <SectionTitle id="pf-look">Aspetto e pubblicazione</SectionTitle>
          <fieldset>
            <legend className={labelCls}>Tono della testata</legend>
            <p className={hintCls}>Uno dei 9 toni del logo. Il testo sulla testata resta nero.</p>
            <div className="flex flex-wrap gap-2 mt-2">
              {SPECTRUM.map((hex, i) => (
                <label key={hex} className="cursor-pointer">
                  <input type="radio" name="pf-tone" value={i} checked={p.tone === i} onChange={() => set('tone', i)} className="sr-only peer" />
                  <span className="min-h-11 px-3 inline-flex items-center gap-2 border-2 border-neutral-300 dark:border-neutral-700 text-sm text-neutral-900 dark:text-white peer-checked:border-neutral-900 dark:peer-checked:border-white peer-checked:font-semibold peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-[#FF4D4D] peer-focus-visible:outline-offset-2">
                    <i aria-hidden="true" className="block w-5 h-5 border border-neutral-900" style={{ background: hex }} />{TONES[i]}
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
          <div>
            <p className={hintCls}>Anteprima della testata</p>
            <div aria-hidden="true" className="mt-1 px-5 py-6 border-2 border-neutral-900 dark:border-white" style={{ background: SPECTRUM[p.tone] ?? SPECTRUM[4] }}>
              <p className="font-display font-extrabold text-3xl text-[#0A0A0A] break-words">{p.name || 'Titolo del progetto'}</p>
              {p.subtitle && <p className="mt-1 text-[#0A0A0A]">{p.subtitle}</p>}
            </div>
          </div>
          <TextField id="pf-order" label="Ordine nell'elenco" hint="Numero da -999 a 999: i più bassi vengono prima." type="number" min={-999} max={999} step={1}
            value={p.order} onChange={e => set('order', Math.trunc(Number(e.target.value)) || 0)} />
          <label className="min-h-11 inline-flex items-center gap-3 text-[15px] font-semibold text-neutral-900 dark:text-white cursor-pointer">
            <input type="checkbox" checked={p.published} disabled={p.archived} onChange={e => set('published', e.target.checked)} className="w-5 h-5 accent-neutral-900 dark:accent-white" />
            Pubblicato sul sito (in /progetti)
          </label>
          {p.archived && <p className={hintCls}>Il progetto è archiviato: ripristinalo per poterlo pubblicare.</p>}
        </section>

        <Rows id="pf-sec" title="Sezioni" hint="Blocchi di testo con un titolo, nell'ordine in cui compaiono." items={p.sections} max={20} addLabel="+ Aggiungi sezione"
          blank={{ title: '', text: '' }} fields={[{ k: 'title', label: 'Titolo', max: 120 }, { k: 'text', label: 'Testo', area: true, max: 5000 }]} onChange={v => set('sections', v)} />
        <Rows id="pf-ev" title="Appuntamenti" hint="Concerti, incontri, scadenze. La data è facoltativa." items={p.events} max={40} addLabel="+ Aggiungi appuntamento"
          blank={{ title: '', date: '', place: '', text: '' }}
          fields={[{ k: 'title', label: 'Titolo', max: 120 }, { k: 'date', label: 'Data', type: 'date' }, { k: 'place', label: 'Luogo', max: 120 }, { k: 'text', label: 'Dettagli', area: true, rows: 3, max: 1000 }]}
          onChange={v => set('events', v)} />
        <Rows id="pf-pa" title="Partner" items={p.partners} max={40} addLabel="+ Aggiungi partner" blank={{ name: '', url: '' }}
          fields={[{ k: 'name', label: 'Nome', max: 120 }, { k: 'url', label: 'Sito (facoltativo)', type: 'url', hint: 'Indirizzo completo, per esempio https://…', max: 500 }]}
          onChange={v => set('partners', v)} />
        <Rows id="pf-li" title="Link" items={p.links} max={20} addLabel="+ Aggiungi link" blank={{ label: '', url: '' }}
          fields={[{ k: 'label', label: 'Etichetta', max: 80 }, { k: 'url', label: 'Indirizzo', type: 'url', hint: 'Solo indirizzi http:// o https://', max: 500 }]}
          onChange={v => set('links', v)} />

        <div className="sticky bottom-0 -mx-4 sm:-mx-8 px-4 sm:px-8 py-4 bg-white dark:bg-[#121212] border-t-2 border-neutral-900 dark:border-white flex flex-wrap items-center gap-3">
          <button type="submit" disabled={busy} className={btnPrimary}>{busy ? 'Salvataggio…' : 'Salva'}</button>
          <span role="status" className={hintCls}>{dirty ? 'Modifiche non salvate' : 'Tutto salvato'}</span>
          <span className="flex-1" />
          {p.archived ? (
            <button type="button" disabled={busy} onClick={() => save({ ...p, archived: false }, 'Progetto ripristinato come bozza.')} className={btn}>Ripristina</button>
          ) : (
            <button type="button" disabled={busy} className={btn}
              onClick={() => setConfirm({ title: 'Archiviare il progetto?', message: "Il progetto esce dal sito e dall'elenco dei progetti attivi. Non si cancella nulla: puoi ripristinarlo quando vuoi.", confirmLabel: 'Archivia', onConfirm: () => save({ ...p, archived: true, published: false }, 'Progetto archiviato: non compare più sul sito.') })}>
              Archivia
            </button>
          )}
        </div>
      </form>
    </>
  )
}
