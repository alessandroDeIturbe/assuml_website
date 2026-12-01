'use client'
import CollectionAdmin from '@/components/admin/CollectionAdmin'

const LABELS = { list: 'Convenzioni', add: '+ Nuova convenzione', edit: 'Modifica convenzione', create: 'Aggiungi convenzione', created: 'Convenzione aggiunta in fondo all\'elenco.', saved: 'Convenzione salvata.', empty: 'Nessuna convenzione. Usa «+ Nuova convenzione».' }
const photos = (n) => (n === 0 ? 'senza foto' : n === 1 ? '1 foto' : `${n} foto`)

export default function ConvenzioniPanel({ initialConvenzioni }) {
  return (
    <CollectionAdmin kind="convention" title="Convenzioni" labels={LABELS} initialItems={initialConvenzioni} listHref="/convenzioni"
      sort={(a, b) => a.order - b.order || new Date(b.createdAt) - new Date(a.createdAt)}
      describe={c => `${c.subtitle || 'agevolazione non indicata'} · ${c.address || 'senza indirizzo'} · ${photos(c.images?.length ?? 0)}`} />
  )
}
