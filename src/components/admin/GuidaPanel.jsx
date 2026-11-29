'use client'
import CollectionAdmin from '@/components/admin/CollectionAdmin'

const LABELS = { list: 'Sezioni della guida', add: '+ Nuova sezione', edit: 'Modifica sezione', create: 'Aggiungi sezione', created: 'Sezione aggiunta.', saved: 'Sezione salvata.', empty: 'Nessuna sezione: la pagina Guida mostra «Nessuna sezione pubblicata». Usa «+ Nuova sezione».' }
const cut = (s) => (s.length > 90 ? `${s.slice(0, 90)}…` : s)

export default function GuidaPanel({ initialSections }) {
  return (
    <CollectionAdmin kind="guida" title="Guida studente" labels={LABELS} initialItems={initialSections} listHref="/guida"
      sort={(a, b) => a.order - b.order || new Date(a.createdAt) - new Date(b.createdAt)}
      describe={s => `Ordine ${s.order} · ${cut(s.corpo ?? '')}`} />
  )
}
