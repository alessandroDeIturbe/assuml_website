'use client'
import Link from 'next/link'
import { useRef } from 'react'
import { usePathname } from 'next/navigation'
import { focusRing, mutedCls } from '@/components/admin/parts'

const GROUPS = [
  { title: null, items: [{ href: '/admin', label: 'Da fare' }] },
  { title: 'Coda', items: [
    { href: '/admin/appunti', label: 'Appunti', count: 'notes' },
    { href: '/admin/acquisti', label: 'Ricevute', count: 'receipts' },
    { href: '/admin/ordini', label: 'Ordini shop', count: 'orders' },
  ] },
  { title: 'Contenuti', items: [
    { href: '/admin/bacheca', label: 'Bacheca' },
    { href: '/admin/eventi', label: 'Eventi' },
    { href: '/admin/convenzioni', label: 'Convenzioni' },
    { href: '/admin/guida', label: 'Guida studente' },
    { href: '/admin/comitato', label: 'Comitato' },
    { href: '/admin/progetti', label: 'Progetti', also: '/admin/projects' },
    { href: '/admin/statuto', label: 'Statuto' },
    { href: '/admin/sostienici', label: 'Sostienici' },
    { href: '/admin/shop', label: 'Shop' },
  ] },
  { title: 'Sistema', items: [
    { href: '/admin/storage', label: 'Storage' },
    { href: '/admin/storage-console', label: 'Console storage', external: true },
    { href: '/', label: 'Vedi il sito', site: true },
  ] },
]

function isActive(pathname, item) {
  if (item.site || item.external) return false
  if (item.href === '/admin') return pathname === '/admin'
  const under = (p) => pathname === p || pathname.startsWith(p + '/')
  return under(item.href) || (!!item.also && under(item.also))
}

function NavLinks({ idPrefix, pathname, counts, onNavigate }) {
  return GROUPS.map((g, i) => {
    const gid = `${idPrefix}-nav-${i}`
    return (
      <div key={gid}>
        {g.title && <p id={gid} className={`px-5 pt-4 pb-1.5 text-[13px] font-semibold ${mutedCls}`}>{g.title}</p>}
        <ul aria-labelledby={g.title ? gid : undefined}>
          {g.items.map(item => {
            const active = isActive(pathname, item)
            const n = item.count ? counts[item.count] : null
            // la console è un <a> semplice in una nuova scheda: niente prefetch di una pagina che reindirizza
            const El = item.external ? 'a' : Link
            return (
              <li key={item.href}>
                <El href={item.href} onClick={onNavigate} {...(item.external ? { target: '_blank', rel: 'noopener noreferrer' } : {})} aria-current={active ? 'page' : undefined}
                  className={`flex items-center justify-between gap-3 min-h-11 px-5 text-[15px] font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FF4D4D] focus-visible:outline-offset-[-2px] ${active ? 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-900' : 'text-neutral-900 dark:text-white hover:bg-neutral-100 dark:hover:bg-neutral-800'}`}>
                  <span>{item.label}{(item.site || item.external) && <span aria-hidden="true"> ↗</span>}{item.external && <span className="sr-only"> (nuova scheda, solo dal Mac del server)</span>}</span>
                  {n != null && <span className="font-semibold tabular-nums">{n}<span className="sr-only"> in attesa</span></span>}
                </El>
              </li>
            )
          })}
        </ul>
      </div>
    )
  })
}

export default function AdminNav({ counts, email }) {
  const pathname = usePathname() ?? ''
  const details = useRef(null)
  const closeMenu = () => details.current?.removeAttribute('open')
  return (
    <aside className="border-b-2 lg:border-b-0 lg:border-r-2 border-neutral-900 dark:border-white lg:sticky lg:top-14 lg:self-start lg:h-[calc(100vh-3.5rem)] lg:overflow-y-auto">
      <div className="px-4 lg:px-5 pt-5 pb-3">
        <p className="font-display font-extrabold text-xl tracking-tight text-neutral-900 dark:text-white">ASSUML admin</p>
        <p className={`text-[13px] break-all ${mutedCls}`}>{email}</p>
      </div>
      <details ref={details} className="lg:hidden border-t border-neutral-300 dark:border-neutral-700">
        <summary className={`min-h-11 px-4 flex items-center justify-between gap-3 cursor-pointer text-[15px] font-semibold text-neutral-900 dark:text-white ${focusRing}`}>
          <span>Sezioni</span>
          <span className="text-[13px] font-medium">Appunti {counts.notes} · Ricevute {counts.receipts} · Ordini {counts.orders}</span>
        </summary>
        <nav aria-label="Sezioni admin" className="pb-3">
          <NavLinks idPrefix="m" pathname={pathname} counts={counts} onNavigate={closeMenu} />
        </nav>
      </details>
      <nav aria-label="Sezioni admin" className="hidden lg:block pb-6">
        <NavLinks idPrefix="d" pathname={pathname} counts={counts} />
      </nav>
    </aside>
  )
}
