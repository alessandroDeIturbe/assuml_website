'use client'
import { usePathname } from 'next/navigation'
import { tonesFor } from '@/lib/spectrum'

// Imposta il tono della pagina (--tone) e quello vicino (--tone2) per navbar, titolo e footer
export default function ToneRoot({ children }) {
  const pathname = usePathname()
  const [tone, tone2] = tonesFor(pathname)
  return <div style={{ '--tone': tone, '--tone2': tone2 }}>{children}</div>
}
