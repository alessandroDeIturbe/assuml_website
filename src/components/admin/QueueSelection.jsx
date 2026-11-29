'use client'
import { useRef, useEffect } from 'react'
import { chip, focusRing } from '@/components/admin/parts'

export const checkCls = 'w-5 h-5 accent-neutral-900 dark:accent-white'

// "Seleziona tutte le visibili" (con stato intermedio) e selezione rapida: comuni alle code Appunti e Ricevute
export function SelectionTools({ allChecked, someChecked, onToggleAll, disabled, quick, onQuick, quickDisabled = () => false }) {
  const ref = useRef(null)
  useEffect(() => { if (ref.current) ref.current.indeterminate = someChecked && !allChecked }, [someChecked, allChecked])
  return (
    <>
      <label className="min-h-11 inline-flex items-center gap-3 text-sm font-semibold text-neutral-900 dark:text-white cursor-pointer">
        <input ref={ref} type="checkbox" checked={allChecked} onChange={onToggleAll} disabled={disabled} className={checkCls} />
        Seleziona tutte le visibili
      </label>
      <details className="group">
        <summary className={`min-h-11 flex items-center justify-between gap-2 cursor-pointer text-sm font-semibold text-neutral-900 dark:text-white ${focusRing}`}>
          <span>Selezione rapida</span>
          <span aria-hidden="true" className="group-open:rotate-180">▾</span>
        </summary>
        <div role="group" aria-label="Selezione rapida" className="flex flex-wrap gap-2 pb-2">
          {quick.map(q => (
            <button key={q.kind} type="button" className={chip} onClick={() => onQuick(q.kind)} disabled={quickDisabled(q.kind)}>{q.label}</button>
          ))}
        </div>
      </details>
    </>
  )
}

// Casella di selezione di una riga della coda (area di 44 px)
export function RowCheck({ checked, onChange, label }) {
  return (
    <label className="w-11 shrink-0 flex items-center justify-center cursor-pointer">
      <input type="checkbox" checked={checked} onChange={onChange} aria-label={label} className={checkCls} />
    </label>
  )
}
