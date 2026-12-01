'use client'
// Carrello nel browser (localStorage): solo id, variante e quantità. Prezzi e disponibilità li decide il server alla cassa.
import { useState, useEffect } from 'react'
import { MAX_LINES, MAX_QTY } from '@/lib/shop.mjs'

const KEY = 'assuml-cart-v1'
const EVENT = 'assuml-cart'

export function readCart() {
  try {
    const a = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return Array.isArray(a) ? a.filter(l => l && typeof l.itemId === 'string' && typeof l.variant === 'string' && Number.isInteger(l.qty) && l.qty > 0 && l.qty <= MAX_QTY).slice(0, MAX_LINES) : []
  } catch { return [] }
}

function writeCart(lines) {
  try { localStorage.setItem(KEY, JSON.stringify(lines)) } catch {}
  window.dispatchEvent(new Event(EVENT))
}

// aggiunge o somma; mai oltre MAX_QTY per riga né oltre MAX_LINES righe
export function addLine(lines, itemId, variant, qty, max = MAX_QTY) {
  const i = lines.findIndex(l => l.itemId === itemId && l.variant === variant)
  if (i >= 0) return lines.map((l, j) => (j === i ? { ...l, qty: Math.min(max, l.qty + qty) } : l))
  return lines.length >= MAX_LINES ? lines : [...lines, { itemId, variant, qty: Math.min(max, qty) }]
}

// [righe, salva, pronto]: letto dopo il montaggio (niente differenze tra server e browser), sincronizzato tra componenti e schede
export function useCart() {
  const [lines, setLines] = useState([])
  const [ready, setReady] = useState(false)
  useEffect(() => {
    const sync = () => setLines(readCart())
    sync()
    setReady(true)
    window.addEventListener(EVENT, sync)
    window.addEventListener('storage', sync)
    return () => { window.removeEventListener(EVENT, sync); window.removeEventListener('storage', sync) }
  }, [])
  const save = (next) => { setLines(next); writeCart(next) }
  return [lines, save, ready]
}
