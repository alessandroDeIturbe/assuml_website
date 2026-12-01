'use client'
import { useState, useRef, useEffect } from 'react'
import dynamic from 'next/dynamic'
import { btn, labelCls, hintCls, errorCls, ruleCls, focusRing } from '@/components/admin/parts'
import SortableList from '@/components/admin/SortableList'
import { imageUrl, MAX_IMAGE_BYTES, hasAlpha } from '@/lib/collections.mjs'

// l'editor (Filerobot, circa 250 KB compressi) si scarica solo quando si apre
const ImageEditor = dynamic(() => import('@/components/admin/ImageEditor'), { ssr: false })

const MAX_SIDE = 1600
const small = `min-h-11 min-w-11 px-2 inline-flex items-center justify-center border-2 border-neutral-900 dark:border-white bg-white dark:bg-[#121212] text-sm font-semibold text-neutral-900 dark:text-white disabled:opacity-50 disabled:cursor-not-allowed ${focusRing}`

// Riduce a 1600 px e ricodifica nel browser: toglie i metadati (EXIF, posizione GPS) e applica la rotazione della foto.
// Con trasparenza (loghi PNG o WebP scontornati) resta PNG; senza diventa JPEG, più leggero. src: un file scelto oppure il canvas dell'editor.
async function prepare(src) {
  const bmp = await createImageBitmap(src)
  const s = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height))
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(bmp.width * s))
  c.height = Math.max(1, Math.round(bmp.height * s))
  const g = c.getContext('2d', { willReadFrequently: true })
  g.drawImage(bmp, 0, 0, c.width, c.height)
  bmp.close?.()
  const encode = (type, q) => new Promise((ok, ko) => c.toBlob(b => (b ? ok(b) : ko(new Error('conversione non riuscita'))), type, q))
  // l'editor restituisce le ultime 2 righe e colonne semitrasparenti (bordo di Konva): non contano come trasparenza
  if (!hasAlpha(g.getImageData(0, 0, Math.max(1, c.width - 2), Math.max(1, c.height - 2)).data)) {
    // JPEG non ha alfa: fondo bianco sotto, come prima della V7 (altrimenti il bordo semitrasparente diventa scuro)
    g.globalCompositeOperation = 'destination-over'
    g.fillStyle = '#FFFFFF'
    g.fillRect(0, 0, c.width, c.height)
    return encode('image/jpeg', 0.85)
  }
  const png = await encode('image/png')
  if (png.size <= MAX_IMAGE_BYTES) return png
  // PNG troppo pesante: WebP con alfa. Un browser che non codifica WebP restituisce PNG e vale il limite di upload.
  return encode('image/webp', 0.9)
}

// Carica nello storage con la rotta esistente (chiave decisa dal server); restituisce la chiave img/<sha256>.<jpg|png|webp>
async function upload(blob) {
  if (blob.size > MAX_IMAGE_BYTES) throw new Error('Anche ridotta, la foto supera 5 MB')
  const res = await fetch('/api/admin/images', { method: 'POST', headers: { 'Content-Type': blob.type }, body: blob }).catch(() => null)
  if (!res) throw new Error('Rete non disponibile: riprova')
  const j = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(j.error ?? `Caricamento non riuscito (${res.status})`)
  return j.key
}

// Campo foto: max = 1 -> valore stringa o null; max > 1 -> array di chiavi (la prima è la copertina).
// Una foto scelta da sola passa dall'editor; più foto insieme si caricano subito e si modificano dopo con «Modifica».
export default function ImageField({ id, label, hint, value, onChange, max = 1 }) {
  const keys = Array.isArray(value) ? value : value ? [value] : []
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  // editor aperto: { src, index, revoke } (index = posizione da sostituire; uguale alla lunghezza = foto nuova)
  const [editing, setEditing] = useState(null)
  const input = useRef(null)
  const main = useRef(null)
  const emit = (next) => onChange(max === 1 ? (next[0] ?? null) : next)
  useEffect(() => () => { if (editing?.revoke) URL.revokeObjectURL(editing.src) }, [editing])

  function pick(e) {
    const files = [...(e.target.files ?? [])].slice(0, max === 1 ? 1 : Math.max(0, max - keys.length))
    e.target.value = ''
    if (!files.length) return
    setError('')
    const bad = files.find(f => !/^image\/(jpeg|png|webp)$/.test(f.type))
    if (bad) { setError(`«${bad.name}»: carica una foto JPEG, PNG o WebP`); return }
    if (files.length === 1) { setEditing({ src: URL.createObjectURL(files[0]), index: max === 1 ? 0 : keys.length, revoke: true }); return }
    setBusy(true)
    ;(async () => {
      const added = []
      for (const f of files) {
        try { added.push(await upload(await prepare(f))) } catch (err) { setError(`«${f.name}»: ${err.message || 'caricamento non riuscito'}`); break }
      }
      setBusy(false)
      if (added.length) emit([...keys, ...added.filter(k => !keys.includes(k))].slice(0, max))
    })()
  }

  function edited(canvas) {
    const at = editing.index
    setEditing(null)
    setBusy(true)
    setError('')
    ;(async () => {
      try {
        const key = await upload(await prepare(canvas))
        const next = at >= keys.length ? [...keys, key] : keys.map((k, i) => (i === at ? key : k))
        emit(next.filter((k, i) => next.indexOf(k) === i).slice(0, max))
      } catch (err) {
        setError(err.message || 'Caricamento non riuscito')
      }
      setBusy(false)
      requestAnimationFrame(() => main.current?.focus())
    })()
  }

  const text = hint ?? (max === 1 ? 'Una foto JPEG, PNG o WebP.' : `Fino a ${max} foto JPEG, PNG o WebP. La prima è la copertina.`)
  return (
    <fieldset className="space-y-2" aria-describedby={`${id}-hint`}>
      <legend className={labelCls}>{label}</legend>
      <p id={`${id}-hint`} className={hintCls}>{text} {max > 1 ? 'Trascina con la maniglia per cambiare l\'ordine. ' : ''}Prima di caricarla puoi ritagliarla e correggerla; le foto vengono ridotte a 1600 px e perdono i dati di posizione. I loghi PNG con sfondo trasparente restano trasparenti.</p>
      {keys.length > 0 && (
        <SortableList items={keys} getId={k => k} getName={k => `la foto ${keys.indexOf(k) + 1}`} label={`Foto: ${label}`} layout="grid"
          disabled={max === 1 || busy} onReorder={emit}
          className="grid grid-cols-2 sm:grid-cols-3 gap-2"
          itemClassName={() => `border ${ruleCls} p-1 space-y-1 bg-white dark:bg-[#121212]`}
          renderItem={(k, handle, i) => (
            <>
              <img src={imageUrl(k)} alt={`Foto ${i + 1}`} className="block w-full aspect-square object-cover bg-neutral-100 dark:bg-neutral-900" />
              <div className="flex flex-wrap gap-1">
                {handle}
                <button type="button" onClick={() => setEditing({ src: imageUrl(k), index: i, revoke: false })} disabled={busy} className={small}>Modifica<span className="sr-only"> la foto {i + 1}</span></button>
                <button type="button" onClick={() => emit(keys.filter(x => x !== k))} disabled={busy} className={small}>Togli<span className="sr-only"> la foto {i + 1}</span></button>
              </div>
            </>
          )} />
      )}
      <input ref={input} id={id} type="file" accept="image/jpeg,image/png,image/webp" multiple={max > 1} onChange={pick} className="sr-only" tabIndex={-1} />
      <button ref={main} type="button" className={btn} onClick={() => input.current?.click()} disabled={busy || (max > 1 && keys.length >= max)}>
        {busy ? 'Caricamento…' : keys.length ? (max === 1 ? 'Sostituisci la foto' : 'Aggiungi foto') : 'Carica foto'}
      </button>
      {error && <p role="alert" className={errorCls}>{error}</p>}
      {editing && <ImageEditor source={editing.src} onDone={edited} onClose={() => setEditing(null)} />}
    </fieldset>
  )
}
