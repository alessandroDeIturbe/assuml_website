'use client'
import { useState, useRef } from 'react'
import { btn, labelCls, hintCls, errorCls, ruleCls, focusRing } from '@/components/admin/parts'
import { imageUrl, MAX_IMAGE_BYTES } from '@/lib/collections.mjs'

const MAX_SIDE = 1600
const small = `min-h-11 min-w-11 px-2 inline-flex items-center justify-center border-2 border-neutral-900 dark:border-white bg-white dark:bg-[#121212] text-sm font-semibold text-neutral-900 dark:text-white disabled:opacity-50 disabled:cursor-not-allowed ${focusRing}`

// Riduce a 1600 px e ricodifica in JPEG nel browser: toglie i metadati (EXIF, posizione GPS) e applica la rotazione della foto
async function prepare(file) {
  const bmp = await createImageBitmap(file)
  const s = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height))
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(bmp.width * s))
  c.height = Math.max(1, Math.round(bmp.height * s))
  const g = c.getContext('2d')
  g.fillStyle = '#FFFFFF'
  g.fillRect(0, 0, c.width, c.height)
  g.drawImage(bmp, 0, 0, c.width, c.height)
  bmp.close?.()
  return new Promise((ok, ko) => c.toBlob(b => (b ? ok(b) : ko(new Error('conversione non riuscita'))), 'image/jpeg', 0.85))
}

// Campo foto: max = 1 -> valore stringa o null; max > 1 -> array di chiavi (la prima è la copertina)
export default function ImageField({ id, label, hint, value, onChange, max = 1 }) {
  const keys = Array.isArray(value) ? value : value ? [value] : []
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const input = useRef(null)
  const emit = (next) => onChange(max === 1 ? (next[0] ?? null) : next)
  const move = (i, d) => {
    const j = i + d
    if (j < 0 || j >= keys.length) return
    const n = [...keys]
    ;[n[i], n[j]] = [n[j], n[i]]
    emit(n)
  }

  async function add(e) {
    // con una sola foto ammessa, la nuova sostituisce la vecchia
    const files = [...(e.target.files ?? [])].slice(0, max === 1 ? 1 : Math.max(0, max - keys.length))
    e.target.value = ''
    if (!files.length) return
    setBusy(true)
    setError('')
    const added = []
    for (const f of files) {
      try {
        if (!/^image\/(jpeg|png|webp)$/.test(f.type)) throw new Error(`«${f.name}»: carica una foto JPEG, PNG o WebP`)
        const blob = await prepare(f)
        if (blob.size > MAX_IMAGE_BYTES) throw new Error(`«${f.name}»: anche ridotta supera 5 MB`)
        const res = await fetch('/api/admin/images', { method: 'POST', headers: { 'Content-Type': 'image/jpeg' }, body: blob }).catch(() => null)
        if (!res) throw new Error('Rete non disponibile: riprova')
        const j = await res.json().catch(() => ({}))
        if (!res.ok) throw new Error(j.error ?? `Caricamento non riuscito (${res.status})`)
        added.push(j.key)
      } catch (err) {
        setError(err.message || 'Caricamento non riuscito')
        break
      }
    }
    setBusy(false)
    if (added.length) emit(max === 1 ? added.slice(0, 1) : [...keys, ...added.filter(k => !keys.includes(k))].slice(0, max))
  }

  const text = hint ?? (max === 1 ? 'Una foto JPEG, PNG o WebP.' : `Fino a ${max} foto JPEG, PNG o WebP. La prima è la copertina.`)
  return (
    <fieldset className="space-y-2" aria-describedby={`${id}-hint`}>
      <legend className={labelCls}>{label}</legend>
      <p id={`${id}-hint`} className={hintCls}>{text} Le foto vengono ridotte a 1600 px e perdono i dati di posizione.</p>
      {keys.length > 0 && (
        <ul className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {keys.map((k, i) => (
            <li key={k} className={`border ${ruleCls} p-1 space-y-1`}>
              <img src={imageUrl(k)} alt={`Foto ${i + 1}`} className="block w-full aspect-square object-cover bg-neutral-100 dark:bg-neutral-900" />
              <div className="flex flex-wrap gap-1">
                {max > 1 && <button type="button" onClick={() => move(i, -1)} disabled={i === 0} className={small} aria-label={`Sposta prima la foto ${i + 1}`}>←</button>}
                {max > 1 && <button type="button" onClick={() => move(i, 1)} disabled={i === keys.length - 1} className={small} aria-label={`Sposta dopo la foto ${i + 1}`}>→</button>}
                <button type="button" onClick={() => emit(keys.filter(x => x !== k))} className={small}>Togli<span className="sr-only"> la foto {i + 1}</span></button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <input ref={input} id={id} type="file" accept="image/jpeg,image/png,image/webp" multiple={max > 1} onChange={add} className="sr-only" tabIndex={-1} />
      <button type="button" className={btn} onClick={() => input.current?.click()} disabled={busy || (max > 1 && keys.length >= max)}>
        {busy ? 'Caricamento…' : keys.length ? (max === 1 ? 'Sostituisci la foto' : 'Aggiungi foto') : 'Carica foto'}
      </button>
      {error && <p role="alert" className={errorCls}>{error}</p>}
    </fieldset>
  )
}
