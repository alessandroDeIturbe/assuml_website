'use client'
import CollectionAdmin from '@/components/admin/CollectionAdmin'

const LABELS = { list: 'Membri del comitato', add: '+ Nuovo membro', edit: 'Modifica membro', create: 'Aggiungi membro', created: 'Membro aggiunto in fondo all\'elenco.', saved: 'Membro salvato.', empty: 'Nessun membro: la pagina Chi siamo mostra «Informazioni sul comitato in aggiornamento». Usa «+ Nuovo membro».' }

// il primo dell'elenco ha il ritratto grande sulla pagina Chi siamo
export default function CommitteePanel({ initialCommittee }) {
  return (
    <CollectionAdmin kind="member" title="Comitato" labels={LABELS} initialItems={initialCommittee} listHref="/associazione"
      sort={(a, b) => a.order - b.order || new Date(a.createdAt) - new Date(b.createdAt)}
      describe={m => `${m.role}${m.email ? ` · ${m.email}` : ''} · ${m.photoKey ? 'con foto' : 'senza foto (iniziali)'}`} />
  )
}
