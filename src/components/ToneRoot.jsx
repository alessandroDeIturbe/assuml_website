'use client'
import { usePathname } from 'next/navigation'
import { toneFor } from '@/lib/spectrum'

// Imposta il tono della pagina (--tone) per navbar, titolo e footer
export default function ToneRoot({ children }) {
  const pathname = usePathname()
  return <div style={{ '--tone': toneFor(pathname) }}>{children}</div>
}
