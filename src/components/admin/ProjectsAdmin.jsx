'use client'
import { useState, useEffect } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { AdminHeader, SectionTitle, TextField, TextArea, Tag, btn, btnPrimary, btnLink, labelCls, hintCls, mutedCls, ruleCls, errorCls } from '@/components/admin/parts'
import { useNotice, Notice, ConfirmDialog, sendJson } from '@/components/admin/ui'
import { slugify, slugError, normalizeProject, hrefFor, TONES } from '@/lib/projects.mjs'
import { SPECTRUM } from '@/lib/spectrum'
import ImageField from '@/components/admin/ImageField'
import SortableList from '@/components/admin/SortableList'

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

// Elenco ripetibile (sezioni, appuntamenti, partner, link): aggiungi, togli e riordina trascinando. Campi: testo, area, foto (image) o casella (check)
// Le righe non hanno un id: la chiave è la posizione (i campi sono controllati, quindi seguono i dati dopo uno spostamento)
function Rows({ id, title, hint, items, fields, max, blank, addLabel, onChange }) {
  const set = (i, k, v) => onChange(items.map((it, j) => (j === i ? { ...it, [k]: v } : it)))
  const keyed = items.map((it, i) => ({ it, key: `${id}-${i}` }))
  return (
    <fieldset className="border-t-2 border-neutral-900 dark:border-white pt-4 space-y-4">
      <legend className="pr-2 font-display text-xl font-extrabold text-neutral-900 dark:text-white">{title}</legend>
      {hint && <p className={hintCls}>{hint}</p>}
      {items.length > 1 && <p className={hintCls}>Trascina con la maniglia per cambiare l'ordine.</p>}
      <SortableList items={keyed} getId={x => x.key} getName={x => `${title} ${keyed.indexOf(x) + 1}`} label={title}
        onReorder={next => onChange(next.map(x => x.it))} disabled={items.length < 2} className="space-y-4"
        itemClassName={() => `border ${ruleCls} p-4 space-y-3 bg-white dark:bg-[#121212]`}
        renderItem={({ it }, handle, i) => (
          <>
            <div className="flex items-center gap-3">{handle}<p className="text-sm font-semibold text-neutral-900 dark:text-white">{title} · {i + 1}</p></div>
            {fields.map(f => f.image
              ? <ImageField key={f.k} id={`${id}-${i}-${f.k}`} label={f.label} hint={f.hint} value={it[f.k] ?? null} onChange={v => set(i, f.k, v)} />
              : f.check
              ? <label key={f.k} className="min-h-11 flex items-center gap-3 text-[15px] font-semibold text-neutral-900 dark:text-white cursor-pointer">
                  <input type="checkbox" checked={it[f.k] === true} onChange={e => set(i, f.k, e.target.checked)} className="w-5 h-5 accent-neutral-900 dark:accent-white" />{f.label}
                </label>
              : f.area
              ? <TextArea key={f.k} id={`${id}-${i}-${f.k}`} label={f.label} rows={f.rows ?? 4} maxLength={f.max} value={it[f.k] ?? ''} onChange={e => set(i, f.k, e.target.value)} />
              : <TextField key={f.k} id={`${id}-${i}-${f.k}`} label={f.label} hint={f.hint} type={f.type ?? 'text'} maxLength={f.max} value={it[f.k] ?? ''} onChange={e => set(i, f.k, e.target.value)} />)}
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => onChange(items.filter((_, j) => j !== i))} className={btn}>Togli<span className="sr-only"> ({title} {i + 1})</span></button>
            </div>
          </>
        )} />
      <button type="button" onClick={() => onChange([...items, { ...blank }])} disabled={items.length >= max} className={btn}>{addLabel}</button>
    </fieldset>
  )
}

// Progetti attivi riordinabili: è l'ordine del menu Progetti e della pagina /progetti. Salva subito e aggiorna il menu (router.refresh).
export function ProjectsOrder({ initial }) {
  const router = useRouter()
  const [list, setList] = useState(initial)
  const [busy, setBusy] = useState(false)
  const { notice, notify, close } = useNotice()
  async function reorder(next) {
    const before = list
    setList(next)
    setBusy(true)
    const r = await sendJson('/api/admin/reorder', 'PATCH', { kind: 'project', ids: next.map(p => p.slug) })
    setBusy(false)
    if (!r.ok) { setList(before); notify('error', `Ordine non salvato: ${r.error}`); return }
    notify('ok', 'Ordine salvato: menu e pagina Progetti sono aggiornati.')
    router.refresh()
  }
  return (
    <>
      <Notice notice={notice} onClose={close} />
      {list.length > 1 && <p className={`mb-2 ${hintCls}`}>Trascina con la maniglia: è l'ordine del menu Progetti e della pagina /progetti.</p>}
      <SortableList items={list} getId={p => p.slug} getName={p => p.name} label="Progetti" onReorder={reorder} disabled={busy || list.length < 2}
        className={`border-t ${ruleCls}`} itemClassName={() => `flex flex-wrap items-center gap-3 py-3 border-b ${ruleCls} bg-white dark:bg-[#121212]`}
        renderItem={(p, handle) => (
          <>
            {handle}
            <div className="min-w-0 flex-1">
              <p className="font-semibold text-neutral-900 dark:text-white break-words">{p.name} {p.published ? <Tag kind="ok">Pubblicato</Tag> : <Tag kind="wait">Bozza</Tag>}</p>
              <p className={`text-[13px] ${mutedCls}`}>{p.href} · modificato: {p.day}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link href={p.editHref} className={btn}>Modifica<span className="sr-only"> {p.name}</span></Link>
              {p.published && <a href={p.href} target="_blank" rel="noopener noreferrer" className={btnLink}>Vedi ↗<span className="sr-only"> la pagina di {p.name}</span></a>}
            </div>
          </>
        )} />
    </>
  )
}

// Editor di un progetto generico. Salvataggio con controllo di versione; "Archivia" al posto di eliminare.
export function ProjectForm({ slug, initial, initialUpdatedAt }) {
  const router = useRouter()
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
    // il menu Progetti sta nel root layout, che le navigazioni lato client non rileggono: refresh lo aggiorna subito
    router.refresh()
  }

  function submit(e) {
    e.preventDefault()
    save(p, live ? 'Progetto salvato: la pagina pubblica è aggiornata.' : 'Bozza salvata.')
  }

  return (
    <>
      <AdminHeader title={p.name || slug}>
        <Link href="/admin/progetti" className={btnLink}>← Progetti</Link>
        {live && <a href={hrefFor(slug)} target="_blank" rel="noopener noreferrer" className={btnLink}>Vedi la pagina ↗</a>}
      </AdminHeader>
      <Notice notice={notice} onClose={close} />
      <ConfirmDialog confirm={confirm} onClose={() => setConfirm(null)} />
      <form onSubmit={submit} noValidate className="px-4 sm:px-8 pt-8 max-w-3xl space-y-10">
        <section aria-labelledby="pf-base" className="space-y-4">
          <SectionTitle id="pf-base">Contenuto principale</SectionTitle>
          <TextField id="pf-kicker" label="Etichetta sopra il titolo (facoltativa)" hint="Riga piccola sopra il titolo, per esempio «Hub Multimediale · ASSUML»." maxLength={120} value={p.kicker ?? ''} onChange={e => set('kicker', e.target.value)} />
          <TextField id="pf-name" label="Titolo" required maxLength={120} value={p.name} onChange={e => set('name', e.target.value)} />
          <TextField id="pf-sub" label="Sottotitolo" maxLength={200} value={p.subtitle} onChange={e => set('subtitle', e.target.value)} />
          <TextArea id="pf-desc" label="Descrizione" hint="Testo introduttivo della pagina. Gli a capo restano." rows={6} maxLength={5000} value={p.description} onChange={e => set('description', e.target.value)} />
          <TextField id="pf-feed" label="Feed YouTube degli episodi (facoltativo)" type="url" hint="Per esempio https://www.youtube.com/feeds/videos.xml?user=NomeCanale oppure ?channel_id=…: la pagina mostra gli ultimi 8 video." maxLength={200} value={p.feed ?? ''} onChange={e => set('feed', e.target.value)} />
          <TextField id="pf-evt" label="Titolo della lista appuntamenti (facoltativo)" hint="Vuoto: «Appuntamenti»." maxLength={120} value={p.eventsTitle ?? ''} onChange={e => set('eventsTitle', e.target.value)} />
          <TextField id="pf-pat" label="Titolo della lista partner (facoltativo)" hint="Vuoto: «Partner»." maxLength={120} value={p.partnersTitle ?? ''} onChange={e => set('partnersTitle', e.target.value)} />
          <details className="border-t-2 border-neutral-900 dark:border-white pt-3">
            <summary className="min-h-11 flex items-center cursor-pointer font-semibold text-neutral-900 dark:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FF4D4D] focus-visible:outline-offset-2">Versione inglese (facoltativa)</summary>
            <p className={`mb-3 ${hintCls}`}>Un campo vuoto mostra il testo italiano anche sul sito in inglese. I testi inglesi di sezioni, appuntamenti, partner e link stanno nei rispettivi riquadri.</p>
            <div className="space-y-4">
              <TextField id="pf-name-en" label="Titolo in inglese" maxLength={120} value={p.name_en ?? ''} onChange={e => set('name_en', e.target.value)} />
              <TextField id="pf-sub-en" label="Sottotitolo in inglese" maxLength={200} value={p.subtitle_en ?? ''} onChange={e => set('subtitle_en', e.target.value)} />
              <TextArea id="pf-desc-en" label="Descrizione in inglese" rows={6} maxLength={5000} value={p.description_en ?? ''} onChange={e => set('description_en', e.target.value)} />
              <TextField id="pf-kicker-en" label="Etichetta sopra il titolo in inglese" maxLength={120} value={p.kicker_en ?? ''} onChange={e => set('kicker_en', e.target.value)} />
              <TextField id="pf-evt-en" label="Titolo della lista appuntamenti in inglese" maxLength={120} value={p.eventsTitle_en ?? ''} onChange={e => set('eventsTitle_en', e.target.value)} />
              <TextField id="pf-pat-en" label="Titolo della lista partner in inglese" maxLength={120} value={p.partnersTitle_en ?? ''} onChange={e => set('partnersTitle_en', e.target.value)} />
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
          <ImageField id="pf-cover" label="Logo o immagine della testata (facoltativo)" hint="Compare sopra il titolo, largo al massimo 14 rem." value={p.cover ?? null} onChange={v => set('cover', v)} />
          <TextField id="pf-order" label="Ordine nell'elenco" hint="Numero da -999 a 999: i più bassi vengono prima." type="number" min={-999} max={999} step={1}
            value={p.order} onChange={e => set('order', Math.trunc(Number(e.target.value)) || 0)} />
          <label className="min-h-11 inline-flex items-center gap-3 text-[15px] font-semibold text-neutral-900 dark:text-white cursor-pointer">
            <input type="checkbox" checked={p.published} disabled={p.archived} onChange={e => set('published', e.target.checked)} className="w-5 h-5 accent-neutral-900 dark:accent-white" />
            Pubblicato sul sito ({hrefFor(slug)})
          </label>
          <p className={hintCls}>Se togli la pubblicazione la pagina non è più raggiungibile, anche dai link fissi del sito (menu, piè di pagina, home).</p>
          {p.archived && <p className={hintCls}>Il progetto è archiviato: ripristinalo per poterlo pubblicare.</p>}
        </section>

        <Rows id="pf-sec" title="Sezioni" hint="Blocchi con etichetta, titolo, testo e foto facoltativi, nell'ordine in cui compaiono. Nel titolo gli a capo restano." items={p.sections} max={20} addLabel="+ Aggiungi sezione"
          blank={{ kicker: '', kicker_en: '', title: '', title_en: '', text: '', text_en: '', image: null, alt: '', alt_en: '' }}
          fields={[
            { k: 'kicker', label: 'Etichetta (facoltativa)', max: 120 },
            { k: 'title', label: 'Titolo', area: true, rows: 2, max: 120 },
            { k: 'text', label: 'Testo', area: true, max: 5000 },
            { k: 'image', label: 'Foto (facoltativa)', image: true },
            { k: 'alt', label: 'Descrizione della foto per chi non vede', max: 200 },
            { k: 'kicker_en', label: 'Etichetta in inglese', max: 120 },
            { k: 'title_en', label: 'Titolo in inglese', area: true, rows: 2, max: 120 },
            { k: 'text_en', label: 'Testo in inglese', area: true, max: 5000 },
            { k: 'alt_en', label: 'Descrizione della foto in inglese', max: 200 },
          ]} onChange={v => set('sections', v)} />
        <Rows id="pf-ev" title="Appuntamenti" hint="Concerti, incontri, scadenze. La data è facoltativa: se nessun appuntamento ha una data, la colonna delle date non compare." items={p.events} max={40} addLabel="+ Aggiungi appuntamento"
          blank={{ title: '', title_en: '', date: '', place: '', place_en: '', text: '', text_en: '' }}
          fields={[
            { k: 'title', label: 'Titolo', max: 120 }, { k: 'date', label: 'Data', type: 'date' }, { k: 'place', label: 'Luogo', max: 120 },
            { k: 'text', label: 'Dettagli', area: true, rows: 3, max: 1000 },
            { k: 'title_en', label: 'Titolo in inglese', max: 120 }, { k: 'place_en', label: 'Luogo in inglese', max: 120 },
            { k: 'text_en', label: 'Dettagli in inglese', area: true, rows: 3, max: 1000 },
          ]}
          onChange={v => set('events', v)} />
        <Rows id="pf-pa" title="Partner" items={p.partners} max={40} addLabel="+ Aggiungi partner" blank={{ name: '', role: '', role_en: '', url: '', logo: null }}
          fields={[
            { k: 'name', label: 'Nome', max: 120 }, { k: 'role', label: 'Ruolo (facoltativo)', hint: 'Per esempio «Partner principale».', max: 120 },
            { k: 'url', label: 'Indirizzo (facoltativo)', hint: 'https://…, mailto:… oppure una pagina del sito come /ramificazioni', max: 500 },
            { k: 'logo', label: 'Logo (facoltativo)', image: true },
            { k: 'role_en', label: 'Ruolo in inglese', max: 120 },
          ]}
          onChange={v => set('partners', v)} />
        <Rows id="pf-li" title="Link" hint="Con «Pulsante in testata» il link compare come bottone sotto il titolo (Spotify e YouTube con il loro colore); gli altri vanno nella lista Link in fondo." items={p.links} max={20} addLabel="+ Aggiungi link" blank={{ label: '', label_en: '', url: '', hero: false }}
          fields={[
            { k: 'label', label: 'Etichetta', max: 80 },
            { k: 'url', label: 'Indirizzo', hint: 'https://…, mailto:… oppure una pagina del sito che inizia con /', max: 500 },
            { k: 'hero', label: 'Pulsante in testata', check: true },
            { k: 'label_en', label: 'Etichetta in inglese', max: 80 },
          ]}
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
