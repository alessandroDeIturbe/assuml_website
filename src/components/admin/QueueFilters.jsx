'use client'
import { inputCls, labelCls, mutedCls, ruleCls, focusRing } from '@/components/admin/parts'
import { activeFilterCount, DEFAULT_FILTERS } from '@/lib/adminutil.mjs'

const selectCls = `mt-1 ${inputCls}`

// Ricerca, filtri e ordinamento di una coda (stato nel genitore). Le scorciatoie delle code non agiscono dentro questi campi (isTyping).
export default function QueueFilters({ id, filters, onChange, authors, authorLabel = 'Autore', priceLabel = 'Prezzo', searchLabel, shown, total, note = '' }) {
  const set = (k) => (e) => onChange({ ...filters, [k]: e.target.value })
  const active = activeFilterCount(filters)
  const dirty = active > 0 || filters.q !== '' || filters.sort !== 'oldest'
  return (
    <div className={`shrink-0 px-4 pt-3 border-b ${ruleCls}`}>
      <label htmlFor={`${id}-q`} className={labelCls}>{searchLabel}</label>
      <input id={`${id}-q`} type="search" value={filters.q} onChange={set('q')} autoComplete="off" className={`mt-1 ${inputCls}`} />
      <details className="group mt-1">
        <summary className={`min-h-11 flex items-center justify-between gap-2 cursor-pointer text-sm font-semibold text-neutral-900 dark:text-white ${focusRing}`}>
          <span>Filtri e ordinamento{active ? ` (${active} ${active === 1 ? 'attivo' : 'attivi'})` : ''}</span>
          <span aria-hidden="true" className="group-open:rotate-180">▾</span>
        </summary>
        <div className="grid grid-cols-2 gap-x-2 gap-y-3 pb-3">
          <div>
            <label htmlFor={`${id}-price`} className={labelCls}>{priceLabel}</label>
            <select id={`${id}-price`} value={filters.price} onChange={set('price')} className={selectCls}>
              <option value="all">Tutti</option>
              <option value="free">Gratuiti</option>
              <option value="paid">A pagamento</option>
            </select>
          </div>
          <div>
            <label htmlFor={`${id}-age`} className={labelCls}>In attesa</label>
            <select id={`${id}-age`} value={filters.age} onChange={set('age')} className={selectCls}>
              <option value="all">Da qualsiasi data</option>
              <option value="today">Da oggi</option>
              <option value="48h">Da oltre 48 ore</option>
              <option value="7d">Da oltre 7 giorni</option>
            </select>
          </div>
          <div className="col-span-2">
            <label htmlFor={`${id}-author`} className={labelCls}>{authorLabel}</label>
            <select id={`${id}-author`} value={filters.author} onChange={set('author')} className={selectCls}>
              <option value="">Tutti ({total})</option>
              {authors.map(a => <option key={a.key} value={a.key}>{a.label} ({a.n})</option>)}
            </select>
          </div>
          <div className="col-span-2">
            <label htmlFor={`${id}-sort`} className={labelCls}>Ordine</label>
            <select id={`${id}-sort`} value={filters.sort} onChange={set('sort')} className={selectCls}>
              <option value="oldest">Dal più vecchio</option>
              <option value="newest">Dal più recente</option>
              <option value="price">Prezzo più alto</option>
            </select>
          </div>
        </div>
      </details>
      <div className={`flex items-center justify-between gap-2 text-[13px] ${mutedCls}`}>
        <span role="status">{shown === total ? `${total} in attesa` : `${shown} di ${total} mostrati`}{note}</span>
        {dirty && (
          <button type="button" onClick={() => onChange(DEFAULT_FILTERS)}
            className={`min-h-11 px-1 underline underline-offset-4 font-semibold text-neutral-900 dark:text-white ${focusRing}`}>Azzera filtri</button>
        )}
      </div>
    </div>
  )
}
