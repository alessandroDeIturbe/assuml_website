'use client'
import { useState } from 'react'
import { AdminHeader, SectionTitle, TextField, TextArea, btn, btnPrimary, btnLink, mutedCls, ruleCls, errorCls } from '@/components/admin/parts'
import { useNotice, Notice, ConfirmDialog, sendJson } from '@/components/admin/ui'

const newestFirst = (a, b) => new Date(b.createdAt) - new Date(a.createdAt)

export default function AnnouncementsPanel({ initialAnnouncements }) {
  const [items, setItems] = useState(initialAnnouncements)
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [confirm, setConfirm] = useState(null)
  const { notice, notify, close } = useNotice()

  async function publish(e) {
    e.preventDefault()
    setSaving(true); setError('')
    const r = await sendJson('/api/admin/announcements', 'POST', { title, body, title_en: titleEn, body_en: bodyEn })
    setSaving(false)
    if (!r.ok) { setError(r.error); return }
    setItems(a => [r.data, ...a])
    setTitle(''); setBody(''); setTitleEn(''); setBodyEn('')
    notify('ok', 'Avviso pubblicato.', { label: 'Disattiva', onClick: () => deactivate(r.data) })
  }

  // Disattivare è reversibile: niente conferma, ma undo nel messaggio (PATCH riattiva)
  async function deactivate(item) {
    const r = await sendJson(`/api/admin/announcements/${item.id}`, 'DELETE')
    if (!r.ok) { notify('error', `Avviso non disattivato: ${r.error}`); return }
    setItems(a => a.filter(x => x.id !== item.id))
    notify('ok', 'Avviso disattivato.', { label: 'Annulla', onClick: () => reactivate([item]) })
  }

  async function reactivate(list) {
    const back = []
    for (const item of list) {
      const r = await sendJson(`/api/admin/announcements/${item.id}`, 'PATCH')
      if (r.ok) back.push(item)
    }
    setItems(a => [...back, ...a.filter(x => !back.some(b => b.id === x.id))].sort(newestFirst))
    if (back.length === list.length) notify('ok', back.length === 1 ? 'Avviso riattivato.' : `${back.length} avvisi riattivati.`)
    else notify('error', `Riattivati ${back.length} avvisi su ${list.length}: ricarica la pagina e controlla.`)
  }

  async function clearAll() {
    const list = items
    const r = await sendJson('/api/admin/announcements/clear', 'POST')
    if (!r.ok) { notify('error', `Avvisi non disattivati: ${r.error}`); return }
    setItems([])
    notify('ok', `${list.length} avvisi disattivati.`, { label: 'Annulla', onClick: () => reactivate(list) })
  }

  return (
    <>
      <AdminHeader title="Bacheca" />
      <Notice notice={notice} onClose={close} />
      <ConfirmDialog confirm={confirm} onClose={() => setConfirm(null)} />
      <div className="px-4 sm:px-8 py-8 grid gap-10 lg:grid-cols-[minmax(0,1fr)_380px] items-start">
        <section aria-labelledby="h-attivi">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <SectionTitle id="h-attivi">Avvisi attivi ({items.length})</SectionTitle>
            {items.length > 1 && (
              <button type="button" className={btnLink}
                onClick={() => setConfirm({ title: `Disattivare ${items.length} avvisi attivi?`, message: 'Gli studenti non li vedranno più. Potrai annullare dal messaggio che compare subito dopo.', confirmLabel: 'Disattiva tutti', onConfirm: clearAll })}>
                Disattiva tutti
              </button>
            )}
          </div>
          {items.length === 0 ? (
            <p className="text-[15px]">Nessun avviso attivo: la bacheca del sito è vuota. <a href="#nuovo" className={btnLink}>Nuovo avviso</a></p>
          ) : (
            <ul className={`border-t ${ruleCls}`}>
              {items.map(a => (
                <li key={a.id} className={`flex flex-wrap items-start justify-between gap-4 py-3 border-b ${ruleCls}`}>
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-neutral-900 dark:text-white">{a.title}</p>
                    <p className="text-[15px] line-clamp-2">{a.body}</p>
                    <p className={`text-[13px] ${mutedCls}`}>Pubblicato il {new Date(a.createdAt).toLocaleDateString('it-IT', { timeZone: 'Europe/Zurich' })}</p>
                  </div>
                  <button type="button" onClick={() => deactivate(a)} className={btn} aria-label={`Disattiva l'avviso ${a.title}`}>Disattiva</button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section id="nuovo" aria-labelledby="h-nuovo" className="lg:sticky lg:top-20 border-2 border-neutral-900 dark:border-white p-5 scroll-mt-20">
          <SectionTitle id="h-nuovo">Nuovo avviso</SectionTitle>
          <form onSubmit={publish} className="space-y-4">
            <TextField id="ann-title" label="Titolo" required value={title} onChange={e => setTitle(e.target.value)} hint="Es. Riunione assemblea 15 giugno" />
            <TextArea id="ann-body" label="Testo" required rows={5} value={body} onChange={e => setBody(e.target.value)} />
            <p className={`text-[13px] ${mutedCls}`}>{body.length} caratteri</p>
            <details className="border-t-2 border-neutral-900 dark:border-white pt-3">
              <summary className="min-h-11 flex items-center cursor-pointer font-semibold text-neutral-900 dark:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FF4D4D] focus-visible:outline-offset-2">Versione inglese (facoltativa)</summary>
              <p className={`mb-3 text-[13px] ${mutedCls}`}>Un campo vuoto mostra il testo italiano anche sul sito in inglese.</p>
              <div className="space-y-4">
                <TextField id="ann-title-en" label="Titolo in inglese" maxLength={200} value={titleEn} onChange={e => setTitleEn(e.target.value)} />
                <TextArea id="ann-body-en" label="Testo in inglese" rows={4} maxLength={5000} value={bodyEn} onChange={e => setBodyEn(e.target.value)} />
              </div>
            </details>
            <details className="border-t-2 border-neutral-900 dark:border-white pt-3">
              <summary className="min-h-11 flex items-center cursor-pointer font-semibold text-neutral-900 dark:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FF4D4D] focus-visible:outline-offset-2">Versione inglese (facoltativa)</summary>
              <p className={`mb-3 text-[13px] ${mutedCls}`}>Un campo vuoto mostra il testo italiano anche sul sito in inglese.</p>
              <div className="space-y-4">
                <TextField id="ann-title-en" label="Titolo in inglese" maxLength={200} value={titleEn} onChange={e => setTitleEn(e.target.value)} />
                <TextArea id="ann-body-en" label="Testo in inglese" rows={4} maxLength={5000} value={bodyEn} onChange={e => setBodyEn(e.target.value)} />
              </div>
            </details>
            {error && <p role="alert" className={errorCls}>{error}</p>}
            <button type="submit" disabled={saving} className={btnPrimary}>{saving ? 'Pubblicazione…' : 'Pubblica avviso'}</button>
          </form>
        </section>
      </div>
    </>
  )
}
