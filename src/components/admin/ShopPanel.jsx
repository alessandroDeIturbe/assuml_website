'use client'
import CollectionAdmin from '@/components/admin/CollectionAdmin'
import { formatChf } from '@/lib/collections.mjs'

const LABELS = { list: 'Articoli', add: '+ Nuovo articolo', edit: 'Modifica articolo', create: 'Aggiungi articolo', created: 'Articolo aggiunto.', saved: 'Articolo salvato.', empty: 'Nessun articolo. Usa «+ Nuovo articolo»: nasce come bozza finché non spunti «In vendita».' }
// lo stato si dice a parole: archiviato, bozza, esaurito, in vendita
const status = (it) => (!it.active ? ['plain', 'Archiviato'] : !it.published ? ['wait', 'Bozza'] : it.soldOut ? ['late', 'Esaurito'] : ['ok', 'In vendita'])

export default function ShopPanel({ initialItems }) {
  return (
    <CollectionAdmin kind="shop" title="Shop" labels={LABELS} initialItems={initialItems} listHref="/shop" status={status}
      isLive={it => it.active && it.published}
      sort={(a, b) => a.order - b.order || new Date(a.createdAt) - new Date(b.createdAt)}
      describe={it => `${formatChf(it.priceCents)} · ordine ${it.order} · ${it.orderUrl ? 'si ordina dal link' : 'si ordina per email'}`} />
  )
}
