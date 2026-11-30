'use client'
import CollectionAdmin from '@/components/admin/CollectionAdmin'

const LABELS = { list: 'Eventi', add: '+ Nuovo evento', edit: 'Modifica evento', create: 'Aggiungi evento', created: 'Evento aggiunto.', saved: 'Evento salvato.', empty: 'Nessun evento. Usa «+ Nuovo evento».' }
const when = (d) => new Date(d).toLocaleString('it-IT', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Europe/Zurich' })

// projects: [{ value: slug, label: nome }] per il campo «Progetto»
export default function EventsPanel({ initialEvents, now, projects = [] }) {
  const name = (slug) => projects.find(p => p.value === slug)?.label ?? slug
  return (
    <CollectionAdmin kind="event" title="Eventi" labels={LABELS} initialItems={initialEvents} listHref="/eventi" choices={{ project: projects }}
      sort={(a, b) => new Date(a.date) - new Date(b.date)}
      describe={ev => `${when(ev.date)}${new Date(ev.date).getTime() < now ? ' (passato)' : ''} · ${ev.tipo || 'Evento'} · ${ev.luogo || 'luogo non indicato'}${ev.project ? ` · ${name(ev.project)}` : ''}`}
      publicHref={ev => `/eventi/${ev.id}`} />
  )
}
