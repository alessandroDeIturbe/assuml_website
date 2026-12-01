'use client'
import { useState } from 'react'
import Link from 'next/link'
import { SectionTitle, TextField, TextArea, btnPrimary, btnLink, hintCls, focusRing } from '@/components/admin/parts'
import { useNotice, Notice, sendJson } from '@/components/admin/ui'
import { normalizeShopSettings } from '@/lib/shop.mjs'

// Impostazioni dello shop (riga Project 'shop'): dove si paga con TWINT o bonifico, come si ritira, quali metodi offrire alla cassa
export default function ShopSettingsPanel({ initial, initialUpdatedAt }) {
  const [s, setS] = useState(initial)
  const [updatedAt, setUpdatedAt] = useState(initialUpdatedAt)
  const [busy, setBusy] = useState(false)
  const [dirty, setDirty] = useState(false)
  const { notice, notify, close } = useNotice()
  const set = (k, v) => { setS(x => ({ ...x, [k]: v })); setDirty(true) }

  async function save(e) {
    e.preventDefault()
    const check = normalizeShopSettings(s)
    if (!check.ok) { notify('error', check.error); return }
    setBusy(true)
    const r = await sendJson('/api/admin/shop/settings', 'PATCH', { content: check.value, expectedUpdatedAt: updatedAt })
    setBusy(false)
    if (!r.ok) { notify('error', r.error); return }
    setS(r.data.content)
    setUpdatedAt(r.data.updatedAt)
    setDirty(false)
    notify('ok', 'Impostazioni dello shop salvate.')
  }

  const box = (k, label) => (
    <label className="min-h-11 flex items-center gap-3 text-[15px] font-semibold text-neutral-900 dark:text-white cursor-pointer">
      <input type="checkbox" checked={s[k] === true} onChange={e => set(k, e.target.checked)} className="w-5 h-5 accent-neutral-900 dark:accent-white" />{label}
    </label>
  )
  return (
    <section aria-labelledby="ss-title" className="px-4 sm:px-8 pb-12 max-w-3xl">
      <Notice notice={notice} onClose={close} />
      <form onSubmit={save} noValidate className="border-2 border-neutral-900 dark:border-white p-5 space-y-4">
        <SectionTitle id="ss-title">Pagamento e ritiro</SectionTitle>
        <p className={hintCls}>Gli ordini da verificare e da consegnare sono in <Link href="/admin/ordini" className={btnLink}>Ordini shop</Link>. La carta usa Stripe (oggi solo in modalità test).</p>
        <fieldset className="space-y-1">
          <legend className="text-sm font-semibold text-neutral-900 dark:text-white">Metodi offerti alla cassa</legend>
          {box('stripe', 'Carta (Stripe)')}
          {box('manual', 'TWINT o bonifico con ricevuta')}
        </fieldset>
        <TextField id="ss-ben" label="Intestatario" hint="Es. Associazione Studenti ASSUML" maxLength={120} value={s.beneficiary ?? ''} onChange={e => set('beneficiary', e.target.value)} />
        <TextField id="ss-iban" label="IBAN (CH o LI)" hint="Viene controllato e mostrato a gruppi di quattro." maxLength={42} value={s.iban ?? ''} onChange={e => set('iban', e.target.value)} />
        <TextField id="ss-twint" label="TWINT" hint="Numero o nome a cui inviare il pagamento." maxLength={60} value={s.twint ?? ''} onChange={e => set('twint', e.target.value)} />
        <TextArea id="ss-note" label="Nota per il pagamento (facoltativa)" hint="Compare sotto le coordinate. La causale con il numero d'ordine viene aggiunta da sola." rows={2} maxLength={500} value={s.note ?? ''} onChange={e => set('note', e.target.value)} />
        <TextArea id="ss-pickup" label="Istruzioni di ritiro" hint="Dove e quando si ritira al Conservatorio. Gli a capo restano." rows={4} maxLength={1000} value={s.pickup ?? ''} onChange={e => set('pickup', e.target.value)} />
        <details className="border-t-2 border-neutral-900 dark:border-white pt-3">
          <summary className={`min-h-11 flex items-center cursor-pointer font-semibold text-neutral-900 dark:text-white ${focusRing}`}>Versione inglese (facoltativa)</summary>
          <div className="space-y-4 mt-2">
            <TextArea id="ss-note-en" label="Nota per il pagamento in inglese" rows={2} maxLength={500} value={s.note_en ?? ''} onChange={e => set('note_en', e.target.value)} />
            <TextArea id="ss-pickup-en" label="Istruzioni di ritiro in inglese" rows={4} maxLength={1000} value={s.pickup_en ?? ''} onChange={e => set('pickup_en', e.target.value)} />
          </div>
        </details>
        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" disabled={busy} className={btnPrimary}>{busy ? 'Salvataggio…' : 'Salva le impostazioni'}</button>
          <span role="status" className={hintCls}>{dirty ? 'Modifiche non salvate' : ''}</span>
        </div>
      </form>
    </section>
  )
}
