// Classi e componenti senza stato dell'admin. Niente 'use client': si importano sia da pagine server sia da componenti client.

export const focusRing = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FF4D4D] focus-visible:outline-offset-2'
const base = 'min-h-11 px-4 inline-flex items-center justify-center gap-2 border-2 text-[15px] font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FF4D4D] focus-visible:outline-offset-2'
export const btn = `${base} border-neutral-900 dark:border-white bg-white dark:bg-[#121212] text-neutral-900 dark:text-white hover:bg-neutral-100 dark:hover:bg-neutral-800`
export const btnPrimary = `${base} border-neutral-900 dark:border-white bg-neutral-900 dark:bg-white text-white dark:text-neutral-900 hover:opacity-90`
export const btnApprove = `${base} border-neutral-900 bg-[#AAFF00] text-neutral-900 hover:brightness-95`
export const btnDanger = `${base} border-neutral-900 bg-[#FF4D4D] text-neutral-900 hover:brightness-95`
export const btnLink = 'min-h-11 px-1 inline-flex items-center gap-2 text-[15px] font-semibold underline underline-offset-4 text-neutral-900 dark:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FF4D4D] focus-visible:outline-offset-2'
export const chip = 'min-h-11 px-3 inline-flex items-center border border-neutral-900 dark:border-white bg-white dark:bg-[#121212] text-[13px] font-medium text-neutral-900 dark:text-white hover:bg-neutral-100 dark:hover:bg-neutral-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FF4D4D] focus-visible:outline-offset-2'
export const inputCls = 'min-h-11 w-full border-2 border-neutral-900 dark:border-white bg-white dark:bg-[#121212] px-3 py-2 text-[15px] text-neutral-900 dark:text-white placeholder:text-neutral-500 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FF4D4D] focus-visible:outline-offset-2'
export const labelCls = 'block text-sm font-semibold text-neutral-900 dark:text-white'
export const hintCls = 'text-[13px] text-neutral-600 dark:text-neutral-400'
export const mutedCls = 'text-neutral-600 dark:text-neutral-400'
export const ruleCls = 'border-neutral-300 dark:border-neutral-700'
export const errorCls = 'text-sm font-semibold text-ink-red dark:text-brand-red'

export function Kbd({ children }) {
  return <kbd className="font-sans text-xs font-semibold border border-neutral-300 dark:border-neutral-700 px-1.5 py-0.5 text-neutral-600 dark:text-neutral-400">{children}</kbd>
}

// Etichetta di stato: campo colorato SEMPRE con testo nero, e sempre con una parola (mai solo colore)
const TAG = { late: 'bg-[#FF4D4D]', wait: 'bg-[#00CFCF]', ok: 'bg-[#AAFF00]', plain: 'bg-neutral-200' }
export function Tag({ kind = 'plain', children }) {
  return <span className={`inline-block px-2 py-0.5 text-[13px] font-semibold text-neutral-900 align-middle ${TAG[kind] ?? TAG.plain}`}>{children}</span>
}

// Testata di pagina: data-plain impedisce la testata a poster di globals.css
export function AdminHeader({ title, children }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-4 px-4 sm:px-8 py-5 border-b-2 border-neutral-900 dark:border-white">
      <h1 data-plain className="text-[26px] sm:text-[32px] leading-[44px] text-neutral-900 dark:text-white">{title}</h1>
      {children && <div className="flex flex-wrap items-center gap-3 text-[13px] text-neutral-600 dark:text-neutral-400">{children}</div>}
    </div>
  )
}

export function EmptyState({ children, action = null }) {
  return (
    <div className="px-4 sm:px-8 py-10">
      <p className="text-[15px] text-neutral-900 dark:text-white max-w-[60ch]">{children}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}

export function SectionTitle({ id, children }) {
  return <h2 id={id} className="text-xl text-neutral-900 dark:text-white mb-3">{children}</h2>
}

export function TextField({ id, label, hint, required = false, ...rest }) {
  return (
    <div className="space-y-1">
      <label htmlFor={id} className={labelCls}>{label}{required && <span className="font-normal text-neutral-600 dark:text-neutral-400"> (obbligatorio)</span>}</label>
      {hint && <p id={`${id}-hint`} className={hintCls}>{hint}</p>}
      <input id={id} required={required} aria-describedby={hint ? `${id}-hint` : undefined} className={inputCls} {...rest} />
    </div>
  )
}

export function TextArea({ id, label, hint, required = false, rows = 4, ...rest }) {
  return (
    <div className="space-y-1">
      <label htmlFor={id} className={labelCls}>{label}{required && <span className="font-normal text-neutral-600 dark:text-neutral-400"> (obbligatorio)</span>}</label>
      {hint && <p id={`${id}-hint`} className={hintCls}>{hint}</p>}
      <textarea id={id} required={required} rows={rows} aria-describedby={hint ? `${id}-hint` : undefined} className={`${inputCls} resize-y`} {...rest} />
    </div>
  )
}

export function SearchBox({ id, value, onChange, label = 'Cerca' }) {
  return (
    <div className="max-w-sm mb-4">
      <label htmlFor={id} className={labelCls}>{label}</label>
      <input id={id} type="search" value={value} onChange={e => onChange(e.target.value)} className={`mt-1 ${inputCls}`} />
    </div>
  )
}
