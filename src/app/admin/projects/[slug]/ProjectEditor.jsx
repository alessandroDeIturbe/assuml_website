'use client'
import { useState, useCallback, useEffect, useId } from 'react'

const FIELD_LABELS = { name: 'Nome', role: 'Ruolo', href: 'Link', titolo: 'Titolo', desc: 'Descrizione', luogo: 'Luogo' }
const FOCUS = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FF4D4D] focus-visible:outline-offset-2'
const GROUP_LABEL = 'text-sm font-semibold text-neutral-700 dark:text-neutral-300'

// ── Helpers ───────────────────────────────────────────────────────────────
function Field({ label, value, onChange, multiline = false, hint }) {
  const id = useId()
  const cls = `w-full border-b border-neutral-300 dark:border-neutral-700 bg-transparent py-1.5 text-sm focus:border-neutral-900 dark:focus:border-white transition resize-none ${FOCUS}${multiline ? '' : ' min-h-11'}`
  return (
    <div className="space-y-1">
      <label htmlFor={id} className={GROUP_LABEL}>{label}</label>
      {hint && <p id={`${id}-hint`} className="text-xs text-neutral-600 dark:text-neutral-400">{hint}</p>}
      {multiline
        ? <textarea id={id} rows={4} value={value} onChange={e => onChange(e.target.value)}
            aria-describedby={hint ? `${id}-hint` : undefined} className={cls} />
        : <input id={id} type="text" value={value} onChange={e => onChange(e.target.value)}
            aria-describedby={hint ? `${id}-hint` : undefined} className={cls} />
      }
    </div>
  )
}

function ArrayField({ label, items, onChange, fields }) {
  const baseId = useId()
  const [armed, setArmed] = useState(null) // indice in attesa di conferma rimozione
  useEffect(() => {
    if (armed === null) return
    const t = setTimeout(() => setArmed(null), 4000)
    return () => clearTimeout(t)
  }, [armed])

  const add = () => {
    const blank = Object.fromEntries(fields.map(f => [f, '']))
    onChange([...items, blank])
  }
  const update = (i, key, val) => {
    const next = items.map((item, idx) => idx === i ? { ...item, [key]: val } : item)
    onChange(next)
  }
  const remove = i => { setArmed(null); onChange(items.filter((_, idx) => idx !== i)) }
  const press = i => (armed === i ? remove(i) : setArmed(i))
  const move = (i, dir) => {
    setArmed(null)
    const next = [...items]
    const j = i + dir
    if (j < 0 || j >= next.length) return
    ;[next[i], next[j]] = [next[j], next[i]]
    onChange(next)
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <span className={GROUP_LABEL}>{label}</span>
        <button type="button" onClick={add} aria-label="Aggiungi elemento"
          className={`min-h-11 px-3 inline-flex items-center text-sm border border-neutral-300 dark:border-neutral-700 text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white hover:border-neutral-900 dark:hover:border-white transition ${FOCUS}`}>
          + Aggiungi
        </button>
      </div>
      {items.length === 0 && (
        <p className="text-xs text-neutral-600 dark:text-neutral-400">Nessun elemento.</p>
      )}
      {items.map((item, i) => (
        <div key={i} className="border border-neutral-200 dark:border-neutral-800 p-4 space-y-3 relative">
          <div className="absolute top-2 right-2 flex gap-1">
            <button type="button" aria-label="Sposta su" onClick={() => move(i, -1)}
              className={`min-h-11 min-w-11 inline-flex items-center justify-center text-sm text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white px-1 transition ${FOCUS}`}>↑</button>
            <button type="button" aria-label="Sposta giù" onClick={() => move(i, +1)}
              className={`min-h-11 min-w-11 inline-flex items-center justify-center text-sm text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white px-1 transition ${FOCUS}`}>↓</button>
            <button type="button" aria-label={armed === i ? 'Conferma rimozione' : 'Rimuovi elemento'} onClick={() => press(i)}
              className={armed === i
                ? `min-h-11 min-w-11 px-3 inline-flex items-center justify-center text-sm font-semibold bg-[#FF4D4D] text-neutral-900 transition ${FOCUS}`
                : `min-h-11 min-w-11 inline-flex items-center justify-center text-sm text-neutral-600 dark:text-neutral-400 hover:text-[#FF4D4D] px-1 transition ${FOCUS}`}>
              {armed === i ? 'Conferma' : '✕'}
            </button>
          </div>
          {fields.map(f => {
            const fid = `${baseId}-${i}-${f}`
            return (
              <div key={f} className="space-y-1">
                <label htmlFor={fid} className="text-xs text-neutral-600 dark:text-neutral-400">{FIELD_LABELS[f] ?? f}</label>
                <input id={fid} type="text" value={item[f] ?? ''} onChange={e => update(i, f, e.target.value)}
                  className={`w-full min-h-11 border-b border-neutral-200 dark:border-neutral-700 bg-transparent py-1 text-xs focus:border-neutral-900 dark:focus:border-white transition ${FOCUS}`} />
              </div>
            )
          })}
        </div>
      ))}
    </div>
  )
}

function StringArrayField({ label, items, onChange }) {
  const baseId = useId()
  const [armed, setArmed] = useState(null) // indice in attesa di conferma rimozione
  useEffect(() => {
    if (armed === null) return
    const t = setTimeout(() => setArmed(null), 4000)
    return () => clearTimeout(t)
  }, [armed])

  const add = () => onChange([...items, ''])
  const update = (i, val) => onChange(items.map((v, idx) => idx === i ? val : v))
  const remove = i => { setArmed(null); onChange(items.filter((_, idx) => idx !== i)) }
  const press = i => (armed === i ? remove(i) : setArmed(i))
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className={GROUP_LABEL}>{label}</span>
        <button type="button" onClick={add} aria-label="Aggiungi elemento"
          className={`min-h-11 px-3 inline-flex items-center text-sm border border-neutral-300 dark:border-neutral-700 text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white hover:border-neutral-900 dark:hover:border-white transition ${FOCUS}`}>
          + Aggiungi
        </button>
      </div>
      {items.map((v, i) => (
        <div key={i} className="flex gap-2 items-center">
          <input id={`${baseId}-${i}`} type="text" value={v} onChange={e => update(i, e.target.value)}
            aria-label={`${label} ${i + 1}`}
            className={`flex-1 min-h-11 border-b border-neutral-200 dark:border-neutral-700 bg-transparent py-1 text-xs focus:border-neutral-900 dark:focus:border-white transition ${FOCUS}`} />
          <button type="button" onClick={() => press(i)}
            aria-label={armed === i ? 'Conferma rimozione' : 'Rimuovi elemento'}
            className={armed === i
              ? `min-h-11 min-w-11 px-3 inline-flex items-center justify-center text-sm font-semibold bg-[#FF4D4D] text-neutral-900 transition ${FOCUS}`
              : `min-h-11 min-w-11 inline-flex items-center justify-center text-sm text-neutral-600 dark:text-neutral-400 hover:text-[#FF4D4D] transition ${FOCUS}`}>
            {armed === i ? 'Conferma' : '✕'}
          </button>
        </div>
      ))}
    </div>
  )
}

// ── Forme specifiche per slug ──────────────────────────────────────────────
function CisiamoForm({ content, onChange }) {
  const f = (key) => content[key] ?? ''
  const set = (key, val) => onChange({ ...content, [key]: val })
  const partners = Array.isArray(content.partners) ? content.partners : []

  return (
    <div className="space-y-8">
      <Field label="Sottotitolo hero" value={f('subtitle')} onChange={v => set('subtitle', v)} multiline />
      <Field label="Chi siamo — paragrafo 1" value={f('whoPara1')} onChange={v => set('whoPara1', v)} multiline />
      <Field label="Chi siamo — paragrafo 2" value={f('whoPara2')} onChange={v => set('whoPara2', v)} multiline />
      <ArrayField
        label="Festival partner"
        items={partners}
        onChange={v => set('partners', v)}
        fields={['name', 'role', 'href']}
      />
    </div>
  )
}

function RamificazioniForm({ content, onChange }) {
  const f = (key) => content[key] ?? ''
  const set = (key, val) => onChange({ ...content, [key]: val })
  const events  = Array.isArray(content.events)  ? content.events  : []
  const partners = Array.isArray(content.festivalPartners) ? content.festivalPartners : []

  return (
    <div className="space-y-8">
      <Field label="Edizione" value={f('edition')} onChange={v => set('edition', v)}
        hint="Es. Prima edizione · Lugano, autunno 2025" />
      <Field label="Hero — paragrafo 1" value={f('heroPara1')} onChange={v => set('heroPara1', v)} multiline />
      <Field label="Hero — paragrafo 2" value={f('heroPara2')} onChange={v => set('heroPara2', v)} multiline />
      <Field label="Manifesto — titolo" value={f('manifestoTitle')} onChange={v => set('manifestoTitle', v)}
        multiline hint="Vai a capo con Invio per effetto verticale" />
      <Field label="Manifesto — testo 1" value={f('manifesto1')} onChange={v => set('manifesto1', v)} multiline />
      <Field label="Manifesto — testo 2" value={f('manifesto2')} onChange={v => set('manifesto2', v)} multiline />
      <ArrayField
        label="Programma (eventi)"
        items={events}
        onChange={v => set('events', v)}
        fields={['titolo', 'desc', 'luogo']}
      />
      <StringArrayField
        label="Partner festival"
        items={partners}
        onChange={v => set('festivalPartners', v)}
      />
    </div>
  )
}

// ── Editor principale ─────────────────────────────────────────────────────
export default function ProjectEditor({ slug, initialContent }) {
  const [content, setContent] = useState(initialContent)
  const [saved,   setSaved]   = useState(initialContent)
  const [status,  setStatus]  = useState('idle') // idle | saving | saved | error

  const update = setContent
  const dirty = content !== saved // confronto per riferimento: ogni modifica crea un nuovo oggetto

  useEffect(() => {
    if (!dirty) return
    const h = e => { e.preventDefault(); e.returnValue = '' }
    window.addEventListener('beforeunload', h)
    return () => window.removeEventListener('beforeunload', h)
  }, [dirty])

  const handleSave = useCallback(async () => {
    setStatus('saving')
    try {
      const res = await fetch(`/api/admin/projects/${slug}`, {
        method:  'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify(content),
      })
      if (!res.ok) throw new Error()
      setSaved(content)
      setStatus('saved')
      setTimeout(() => setStatus('idle'), 2500)
    } catch {
      setStatus('error')
      setTimeout(() => setStatus('idle'), 3000)
    }
  }, [slug, content])

  return (
    <form onSubmit={e => { e.preventDefault(); handleSave() }} className="space-y-10">

      {slug === 'cisiamo'       && <CisiamoForm       content={content} onChange={update} />}
      {slug === 'ramificazioni' && <RamificazioniForm content={content} onChange={update} />}

      <div className="pt-6 border-t border-neutral-200 dark:border-neutral-800 flex flex-wrap items-center gap-4">
        <button type="submit" disabled={status === 'saving'}
          className={`min-h-11 px-6 py-2.5 bg-neutral-900 dark:bg-white text-white dark:text-neutral-900 text-sm font-semibold hover:opacity-75 transition disabled:opacity-40 inline-flex items-center ${FOCUS}`}>
          {status === 'saving' ? 'Salvataggio…' : 'Salva modifiche'}
        </button>
        {dirty && (
          <span className="text-sm font-semibold">Modifiche non salvate</span>
        )}
        {status === 'saved' && (
          <span role="status" className="text-ink-acid dark:text-brand-acid text-sm font-semibold">✓ Salvato. Ricarica la pagina pubblica per vedere le modifiche.</span>
        )}
        {status === 'error' && (
          <span role="alert" className="text-ink-red dark:text-brand-red text-sm font-semibold">Non salvato: riprova.</span>
        )}
      </div>

    </form>
  )
}
