'use client'
import CollectionAdmin from '@/components/admin/CollectionAdmin'
import { formatChf } from '@/lib/collections.mjs'

const LABELS = { list: 'Articoli', add: '+ Nuovo articolo', edit: 'Modifica articolo', create: 'Aggiungi articolo', created: 'Articolo aggiunto in fondo all\'elenco.', saved: 'Articolo salvato.', empty: 'Nessun articolo. Usa «+ Nuovo articolo»: nasce come bozza finché non spunti «In vendita».' }
// lo stato si dice a parole: archiviato, bozza, esaurito (a mano o pezzi finiti), in vendita
const status = (it) => (!it.active ? ['plain', 'Archiviato'] : !it.published ? ['wait', 'Bozza'] : it.soldOut || it.stock === 0 ? ['late', 'Esaurito'] : ['ok', 'In vendita'])

export default function ShopPanel({ initialItems }) {
  return (
    <CollectionAdmin kind="shop" title="Shop" labels={LABELS} initialItems={initialItems} listHref="/shop" status={status}
      isLive={it => it.active && it.published}
      sort={(a, b) => a.order - b.order || new Date(a.createdAt) - new Date(b.createdAt)}
      describe={it => `${formatChf(it.priceCents)}${it.variants?.length ? ` · ${it.variants.join(', ')}` : ''} · ${it.stock == null ? 'pezzi senza limite' : it.stock === 1 ? '1 pezzo' : `${it.stock} pezzi`}`} />
  )
}
