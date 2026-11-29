'use client'
import CollectionAdmin from '@/components/admin/CollectionAdmin'

const LABELS = { list: 'Convenzioni', add: '+ Nuova convenzione', edit: 'Modifica convenzione', create: 'Aggiungi convenzione', created: 'Convenzione aggiunta.', saved: 'Convenzione salvata.', empty: 'Nessuna convenzione. Usa «+ Nuova convenzione».' }
const photos = (n) => (n === 0 ? 'senza foto' : n === 1 ? '1 foto' : `${n} foto`)

export default function ConvenzioniPanel({ initialConvenzioni }) {
  return (
    <CollectionAdmin kind="convention" title="Convenzioni" labels={LABELS} initialItems={initialConvenzioni} listHref="/convenzioni"
      sort={(a, b) => new Date(b.createdAt) - new Date(a.createdAt)}
      describe={c => `${c.subtitle || 'agevolazione non indicata'} · ${photos(c.images?.length ?? 0)}`} />
  )
}
