'use client'
// Elenco riordinabile trascinando (dnd-kit): mouse, touch (pressione breve) e tastiera sul pulsante "Sposta"
// (spazio o invio per prendere, frecce per spostare, spazio per lasciare, Esc per annullare), con annunci in italiano.
// renderItem(item, handle, index): handle è il pulsante da mettere nella riga (null se l'elenco è disattivato).
import { DndContext, closestCenter, KeyboardSensor, PointerSensor, TouchSensor, useSensor, useSensors } from '@dnd-kit/core'
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy, rectSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { focusRing } from '@/components/admin/parts'

const handleCls = `min-h-11 min-w-11 shrink-0 inline-flex items-center justify-center border-2 border-neutral-900 dark:border-white bg-white dark:bg-[#121212] text-neutral-900 dark:text-white cursor-grab active:cursor-grabbing touch-none ${focusRing}`

function Grip() {
  return (
    <svg aria-hidden="true" width="14" height="20" viewBox="0 0 14 20" fill="currentColor">
      {[3, 10, 17].map(y => [4, 10].map(x => <circle key={`${x}-${y}`} cx={x} cy={y} r="1.8" />))}
    </svg>
  )
}

function Row({ id, name, disabled, className, children }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id, disabled })
  const style = { transform: CSS.Transform.toString(transform), transition, position: 'relative', zIndex: isDragging ? 10 : undefined }
  const handle = disabled ? null : (
    <button type="button" ref={setActivatorNodeRef} {...attributes} {...listeners} className={handleCls} aria-label={`Sposta ${name}`}>
      <Grip />
    </button>
  )
  return (
    <li ref={setNodeRef} style={style} className={`${className}${isDragging ? ' outline outline-2 outline-[#FF4D4D]' : ''}`}>
      {children(handle)}
    </li>
  )
}

export default function SortableList({ items, getId = (it) => it.id, getName, onReorder, renderItem, label, layout = 'list', className = '', itemClassName = () => '', disabled = false }) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )
  const ids = items.map(getId)
  const nameOf = (id) => { const it = items.find(x => getId(x) === id); return it ? getName(it) : '' }
  const pos = (id) => `posizione ${ids.indexOf(id) + 1} di ${ids.length}`
  const announcements = {
    onDragStart: ({ active }) => `Hai preso ${nameOf(active.id)}, ${pos(active.id)}. Usa le frecce per spostarla, spazio per lasciarla, Esc per annullare.`,
    onDragOver: ({ active, over }) => (over ? `${nameOf(active.id)} sopra ${pos(over.id)}.` : `${nameOf(active.id)} è fuori dall'elenco.`),
    onDragEnd: ({ active, over }) => (over ? `${nameOf(active.id)} lasciata in ${pos(over.id)}.` : `${nameOf(active.id)} lasciata al suo posto.`),
    onDragCancel: ({ active }) => `Spostamento annullato: ${nameOf(active.id)} torna al suo posto.`,
  }
  const screenReaderInstructions = { draggable: 'Per spostare premi spazio o invio, poi usa le frecce e premi di nuovo spazio per lasciare. Esc annulla.' }
  function onDragEnd({ active, over }) {
    if (!over || active.id === over.id) return
    onReorder(arrayMove(items, ids.indexOf(active.id), ids.indexOf(over.id)))
  }
  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd} accessibility={{ announcements, screenReaderInstructions }}>
      <SortableContext items={ids} strategy={layout === 'grid' ? rectSortingStrategy : verticalListSortingStrategy} disabled={disabled}>
        <ul aria-label={label} className={className}>
          {items.map((it, i) => (
            <Row key={ids[i]} id={ids[i]} name={getName(it)} disabled={disabled} className={itemClassName(it)}>
              {(handle) => renderItem(it, handle, i)}
            </Row>
          ))}
        </ul>
      </SortableContext>
    </DndContext>
  )
}
