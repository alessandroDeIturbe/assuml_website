'use client'
import { useState } from 'react'
import { AdminHeader, SectionTitle, TextField, TextArea, btn, btnPrimary, btnLink, hintCls, ruleCls, focusRing } from '@/components/admin/parts'
import { useNotice, Notice, sendJson } from '@/components/admin/ui'
import SortableList from '@/components/admin/SortableList'
import { normalizeSupport, MAX_TIERS } from '@/lib/sostienici.mjs'

const BLANK = { name: '', name_en: '', amount: '', desc: '', desc_en: '' }

// Quote sostenitore e testo del pop-up della pagina /sostienici (riga Project 'sostienici')
export default function SostieniciPanel({ initial, initialUpdatedAt }) {
  const [c, setC] = useState(() => ({ ...initial, tiers: initial.tiers.map(t => ({ ...t, amount: String(t.amount ?? '') })) }))
  const [updatedAt, setUpdatedAt] = useState(initialUpdatedAt)
  const [busy, setBusy] = useState(false)
  const [dirty, setDirty] = useState(false)
  const { notice, notify, close } = useNotice()
  const set = (k, v) => { setC(x => ({ ...x, [k]: v })); setDirty(true) }
  const setTier = (i, k, v) => set('tiers', c.tiers.map((t, j) => (j === i ? { ...t, [k]: v } : t)))
  const keyed = c.tiers.map((t, i) => ({ t, key: `tier-${i}` }))
  // il modulo tiene l'importo come testo; al server va un intero
  const body = () => ({ ...c, tiers: c.tiers.map(t => ({ ...t, amount: /^\d+$/.test(String(t.amount).trim()) ? Number(t.amount) : NaN })) })

  async function save(e) {
    e.preventDefault()
    const check = normalizeSupport(body())
    if (!check.ok) { notify('error', check.error); return }
    setBusy(true)
    const r = await sendJson('/api/admin/sostienici', 'PATCH', { content: check.value, expectedUpdatedAt: updatedAt })
    setBusy(false)
    if (!r.ok) { notify('error', r.error); return }
    setC({ ...r.data.content, tiers: r.data.content.tiers.map(t => ({ ...t, amount: String(t.amount) })) })
    setUpdatedAt(r.data.updatedAt)
    setDirty(false)
    notify('ok', 'Salvato: la pagina Sostienici mostra già le quote nuove.')
  }

  return (
    <>
      <AdminHeader title="Sostienici">
        <a href="/sostienici" target="_blank" rel="noopener noreferrer" className={btnLink}>Vedi la pagina pubblica ↗</a>
      </AdminHeader>
      <Notice notice={notice} onClose={close} />
      <form onSubmit={save} noValidate className="px-4 sm:px-8 py-8 max-w-3xl space-y-10">
        <section aria-labelledby="so-tiers" className="space-y-4">
          <SectionTitle id="so-tiers">Quote sostenitore</SectionTitle>
          <p className={hintCls}>Sul sito ogni quota è un pulsante: chi la tocca legge il testo «Come diventare sostenitore» qui sotto. Importo in CHF all'anno, numero intero. Trascina con la maniglia per cambiare l'ordine.</p>
          <SortableList items={keyed} getId={x => x.key} getName={x => x.t.name || `quota ${keyed.indexOf(x) + 1}`} label="Quote" disabled={c.tiers.length < 2}
            onReorder={next => set('tiers', next.map(x => x.t))} className="space-y-4" itemClassName={() => `border ${ruleCls} p-4 space-y-3 bg-white dark:bg-[#121212]`}
            renderItem={({ t }, handle, i) => (
              <>
                <div className="flex items-center gap-3">{handle}<p className="text-sm font-semibold text-neutral-900 dark:text-white">Quota {i + 1}</p></div>
                <TextField id={`so-name-${i}`} label="Nome" required maxLength={80} value={t.name} onChange={e => setTier(i, 'name', e.target.value)} />
                <TextField id={`so-amount-${i}`} label="Importo annuo (CHF)" required inputMode="numeric" maxLength={6} value={t.amount} onChange={e => setTier(i, 'amount', e.target.value)} />
                <TextArea id={`so-desc-${i}`} label="Cosa comprende" rows={2} maxLength={300} value={t.desc} onChange={e => setTier(i, 'desc', e.target.value)} />
                <TextField id={`so-name-en-${i}`} label="Nome in inglese" maxLength={80} value={t.name_en} onChange={e => setTier(i, 'name_en', e.target.value)} />
                <TextArea id={`so-desc-en-${i}`} label="Cosa comprende, in inglese" rows={2} maxLength={300} value={t.desc_en} onChange={e => setTier(i, 'desc_en', e.target.value)} />
                <button type="button" onClick={() => set('tiers', c.tiers.filter((_, j) => j !== i))} className={btn}>Togli<span className="sr-only"> la quota {i + 1}</span></button>
              </>
            )} />
          <button type="button" onClick={() => set('tiers', [...c.tiers, { ...BLANK }])} disabled={c.tiers.length >= MAX_TIERS} className={btn}>+ Aggiungi quota</button>
        </section>

        <section aria-labelledby="so-how" className="space-y-4">
          <SectionTitle id="so-how">Come diventare sostenitore (testo del pop-up)</SectionTitle>
          <TextArea id="so-howto" label="Testo" hint="Passi da seguire: a chi scrivere, come pagare, quando vale la quota. Gli a capo restano." rows={8} maxLength={3000} value={c.howTo} onChange={e => set('howTo', e.target.value)} />
          <TextField id="so-email" label="Email per aderire" type="email" hint="Il pulsante del pop-up apre una mail a questo indirizzo." maxLength={254} value={c.email} onChange={e => set('email', e.target.value)} />
          <details className="border-t-2 border-neutral-900 dark:border-white pt-3">
            <summary className={`min-h-11 flex items-center cursor-pointer font-semibold text-neutral-900 dark:text-white ${focusRing}`}>Versione inglese (facoltativa)</summary>
            <TextArea id="so-howto-en" label="Testo in inglese" rows={8} maxLength={3000} value={c.howTo_en} onChange={e => set('howTo_en', e.target.value)} />
          </details>
        </section>

        <div className="sticky bottom-0 -mx-4 sm:-mx-8 px-4 sm:px-8 py-4 bg-white dark:bg-[#121212] border-t-2 border-neutral-900 dark:border-white flex flex-wrap items-center gap-3">
          <button type="submit" disabled={busy} className={btnPrimary}>{busy ? 'Salvataggio…' : 'Salva'}</button>
          <span role="status" className={hintCls}>{dirty ? 'Modifiche non salvate' : 'Tutto salvato'}</span>
        </div>
      </form>
    </>
  )
}
