'use client'
import { usePathname } from 'next/navigation'
import { tonesFor } from '@/lib/spectrum'
import { posterUri } from '@/lib/posters'

// Imposta il tono della pagina (--tone), quello vicino (--tone2) e il manifesto della testata (--poster)
export default function ToneRoot({ children }) {
  const pathname = usePathname()
  const [tone, tone2] = tonesFor(pathname)
  return <div style={{ '--tone': tone, '--tone2': tone2, '--poster': posterUri(pathname, tone, tone2) }}>{children}</div>
}
