'use client'
import { useState, useRef, useEffect } from 'react'
import Link              from 'next/link'
import { usePathname }   from 'next/navigation'
import Image             from 'next/image'
import { useTheme }      from 'next-themes'
import { useSession, signOut } from 'next-auth/react'
import { useLang }       from '@/contexts/LanguageContext'

// ── Struttura menu (generata con t() per supporto i18n) ──────────────────
function buildNav(t, lang, projects) {
  return [
    { label: t('nav.chiSiamo'),  href: '/associazione' },
    { label: t('nav.eventi'),    href: '/eventi' },
    {
      label: t('nav.progetti'),
      dropdown: [
        ...projects.map(p => ({ href: p.href, label: lang === 'en' && p.name_en ? p.name_en : p.name })),
        { href: '/progetti',      label: t('nav.tuttiProgetti') },
      ],
    },
    { label: t('nav.shop'),      href: '/shop' },
    {
      label: t('nav.risorse'),
      dropdown: [
        { href: '/appunti',    label: t('nav.appunti') },
        { href: '/convenzioni',label: t('nav.convenzioni') },
        { href: '/guida',      label: t('nav.guida') },
      ],
    },
    { label: t('nav.sostienici'), href: '/sostienici' },
  ]
}

function initials(name, email) {
  if (name) return name.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase()
  return (email?.[0] ?? '?').toUpperCase()
}

function AvatarBubble({ user }) {
  const [imgOk, setImgOk] = useState(true)
  const src = (user.image ?? '').replace(/^"+|"+$/g, '')
  if (src && imgOk) {
    return (
      <img src={src} alt="" width={32} height={32} referrerPolicy="no-referrer"
        className="w-8 h-8 rounded-full object-cover outline outline-1 -outline-offset-1 outline-black/10 dark:outline-white/10"
        onError={() => setImgOk(false)} />
    )
  }
  return (
    <span aria-hidden="true" className="w-8 h-8 rounded-full bg-neutral-900 dark:bg-white text-white dark:text-neutral-900 flex items-center justify-center text-xs font-bold select-none">
      {initials(user.name, user.email)}
    </span>
  )
}

// Dropdown chevron icon
function Chevron({ open }) {
  return (
    <svg className={`w-3 h-3 transition-transform duration-200 motion-reduce:transition-none ${open ? 'rotate-180' : ''}`} aria-hidden="true" viewBox="0 0 12 8" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
      <path d="M1 1l5 5 5-5" />
    </svg>
  )
}

function ThemeIcon({ dark }) {
  return dark ? (
    <svg aria-hidden="true" className="w-4 h-4" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
      <circle cx="8" cy="8" r="3" />
      <path d="M8 1v2M8 13v2M1 8h2M13 8h2M3 3l1.4 1.4M11.6 11.6L13 13M3 13l1.4-1.4M11.6 4.4L13 3" />
    </svg>
  ) : (
    <svg aria-hidden="true" className="w-4 h-4" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round">
      <path d="M13.5 9.5A5.5 5.5 0 016.5 2.5a5.5 5.5 0 107 7z" />
    </svg>
  )
}

export default function Navbar({ projects = [] }) {
  const [mobileOpen,  setMobileOpen]  = useState(false)
  const [dropOpen,    setDropOpen]    = useState(false)   // user avatar dropdown
  const [openMenu,    setOpenMenu]    = useState(null)    // quale dropdown nav è aperto (label)
  const [mobileExpanded, setMobileExpanded] = useState({}) // dropdown aperti nel mobile
  const [mounted,     setMounted]     = useState(false)   // BUG-6: evita hydration mismatch next-themes

  const dropRef = useRef(null)
  const navRef  = useRef(null)
  const pathname = usePathname()

  const { resolvedTheme, setTheme } = useTheme()
  const { data: session }           = useSession()
  const { lang, setLang, t }        = useLang()

  // BUG-6 FIX: next-themes resolvedTheme è undefined su server → hydration mismatch
  useEffect(() => { setMounted(true) }, [])

  // Chiudi al click/tocco fuori e con Esc
  useEffect(() => {
    function handler(e) {
      if (dropRef.current && !dropRef.current.contains(e.target)) setDropOpen(false)
      if (navRef.current  && !navRef.current.contains(e.target))  setOpenMenu(null)
    }
    function onKey(e) {
      if (e.key === 'Escape') { setOpenMenu(null); setDropOpen(false); setMobileOpen(false) }
    }
    document.addEventListener('pointerdown', handler)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', handler)
      document.removeEventListener('keydown', onKey)
    }
  }, [])

  const isActive = href => href && (pathname === href || pathname?.startsWith(href + '/'))
  const toggleLang  = () => setLang(lang === 'it' ? 'en' : 'it')
  const langLabel   = lang === 'it' ? 'Switch to English' : "Passa all'italiano"
  const themeLabel  = resolvedTheme === 'dark' ? 'Passa al tema chiaro' : 'Passa al tema scuro'

  const NAV_STRUCTURE = buildNav(t, lang, projects)

  function toggleMobileSection(label) {
    setMobileExpanded(prev => ({ ...prev, [label]: !prev[label] }))
  }

  return (
    <header className="fixed top-0 inset-x-0 z-50 bg-white dark:bg-[#121212] border-b border-neutral-200 dark:border-neutral-800">
      <nav ref={navRef} aria-label="Principale" className="max-w-6xl mx-auto px-6 h-14 flex items-center justify-between gap-4">

        {/* ── Logo ───────────────────────────────────────────────────── */}
        <Link href="/" className="flex items-center gap-2.5 select-none shrink-0 min-h-11">
          <div className="relative w-7 h-7">
            <Image src="/imgs/logos/assuml_logo.png" alt="" fill className="object-contain" sizes="28px" priority />
          </div>
          <span className="font-black text-lg tracking-tight font-display text-neutral-900 dark:text-white sr-only sm:not-sr-only">ASSUML</span>
        </Link>

        {/* ── Desktop nav ────────────────────────────────────────────── */}
        <ul className="hidden lg:flex items-center gap-1 flex-1">
          {NAV_STRUCTURE.map(item => (
            <li key={item.label} className="relative">
              {item.href ? (
                <Link href={item.href} aria-current={isActive(item.href) ? 'page' : undefined}
                  className={`px-3 py-1.5 text-sm font-medium hover:text-neutral-900 dark:hover:text-white transition-colors duration-150 block ${isActive(item.href) ? 'text-neutral-900 dark:text-white underline underline-offset-8 decoration-4 decoration-[var(--tone)]' : 'text-neutral-600 dark:text-neutral-400'}`}>
                  {item.label}
                </Link>
              ) : (
                <>
                  <button
                    onClick={() => setOpenMenu(openMenu === item.label ? null : item.label)}
                    aria-expanded={openMenu === item.label} aria-haspopup="true"
                    className="flex items-center gap-1 px-3 py-1.5 text-sm font-medium text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white transition-colors duration-150"
                  >
                    {item.label}
                    <Chevron open={openMenu === item.label} />
                  </button>
                  {openMenu === item.label && (
                    <div className="absolute left-0 top-full mt-1 w-48 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 shadow-lg z-50 motion-safe:animate-fade-in">
                      {item.dropdown.map(({ href, label }) => (
                        <Link key={href} href={href}
                          onClick={() => setOpenMenu(null)}
                          aria-current={isActive(href) ? 'page' : undefined}
                          className="flex items-center px-4 py-3 text-sm text-neutral-700 dark:text-neutral-300 hover:bg-neutral-50 dark:hover:bg-neutral-800 transition-colors duration-150">
                          {label}
                        </Link>
                      ))}
                    </div>
                  )}
                </>
              )}
            </li>
          ))}
        </ul>

        {/* ── Right controls ─────────────────────────────────────────── */}
        <div className="flex items-center gap-1.5 shrink-0">
          {/* Language */}
          <button onClick={toggleLang} aria-label={langLabel}
            className="hidden lg:flex items-center min-h-11 text-xs font-mono font-bold text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white transition-colors duration-150 px-2">
            <span className={lang === 'it' ? 'text-neutral-900 dark:text-white underline underline-offset-4' : ''}>IT</span>
            <span aria-hidden="true" className="opacity-40 mx-1">|</span>
            <span lang="en" className={lang === 'en' ? 'text-neutral-900 dark:text-white underline underline-offset-4' : ''}>EN</span>
          </button>

          {/* Theme — renderizzato solo dopo mount per evitare hydration mismatch (BUG-6) */}
          {mounted && (
            <button onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}
              className="hidden lg:flex w-11 h-11 items-center justify-center text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white transition-colors duration-150"
              aria-label={themeLabel}>
              <ThemeIcon dark={resolvedTheme === 'dark'} />
            </button>
          )}

          {/* User avatar / accedi */}
          {session?.user ? (
            <div className="relative hidden lg:block" ref={dropRef}>
              <button onClick={() => setDropOpen(o => !o)} aria-label="Menu account" aria-haspopup="menu" aria-expanded={dropOpen}
                className="rounded-full p-1.5 -m-1.5">
                <AvatarBubble user={session.user} />
              </button>
              {dropOpen && (
                <div className="absolute right-0 top-11 w-56 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 shadow-lg z-50 motion-safe:animate-fade-in">
                  <div className="px-4 py-3 border-b border-neutral-100 dark:border-neutral-800">
                    <p className="text-xs font-semibold text-neutral-900 dark:text-white truncate">{session.user.name ?? 'Utente'}</p>
                    <p className="text-xs font-mono text-neutral-600 dark:text-neutral-400 truncate">{session.user.email}</p>
                  </div>
                  <div className="py-1">
                    <Link href="/area-personale" onClick={() => setDropOpen(false)}
                      className="block px-4 py-3 text-sm font-medium text-neutral-700 dark:text-neutral-300 hover:bg-neutral-50 dark:hover:bg-neutral-800 transition-colors duration-150">
                      {t('nav.areaPersonale')}
                    </Link>
                    <Link href="/shop/ordini" onClick={() => setDropOpen(false)}
                      className="block px-4 py-3 text-sm font-medium text-neutral-700 dark:text-neutral-300 hover:bg-neutral-50 dark:hover:bg-neutral-800 transition-colors duration-150">
                      {t('shop.myOrders')}
                    </Link>
                    {(session.user.isAdmin || session.user.email === 'studenti@conservatorio.ch') && (
                      <Link href="/admin" onClick={() => setDropOpen(false)}
                        className="block px-4 py-3 text-sm font-semibold text-ink-red dark:text-brand-red hover:bg-neutral-50 dark:hover:bg-neutral-800 transition-colors duration-150">
                        {t('nav.pannelloAdmin')}
                      </Link>
                    )}
                  </div>
                  <div className="border-t border-neutral-100 dark:border-neutral-800 py-1">
                    <button onClick={() => { setDropOpen(false); signOut({ callbackUrl: '/' }) }}
                      className="w-full text-left px-4 py-3 text-sm font-medium text-neutral-600 dark:text-neutral-400 hover:bg-neutral-50 dark:hover:bg-neutral-800 transition-colors duration-150">
                      {t('nav.esci')}
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <Link href="/accedi"
              className="hidden lg:inline-flex items-center px-4 py-2.5 text-xs font-semibold bg-neutral-900 dark:bg-white text-white dark:text-neutral-900 transition-colors duration-150 hover:bg-neutral-700 dark:hover:bg-neutral-200">
              {t('nav.accedi')}
            </Link>
          )}

          {/* Hamburger */}
          <button className="lg:hidden grid place-items-center w-11 h-11 -mr-2 text-neutral-700 dark:text-neutral-300"
            onClick={() => setMobileOpen(o => !o)} aria-label={mobileOpen ? 'Chiudi menu' : 'Apri menu'}
            aria-expanded={mobileOpen} aria-controls="mobile-nav">
            <svg aria-hidden="true" className="w-5 h-5" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              {mobileOpen ? <path d="M4 4l12 12M16 4L4 16" /> : <path d="M3 5h14M3 10h14M3 15h9" />}
            </svg>
          </button>
        </div>
      </nav>

      {/* ── Mobile drawer ──────────────────────────────────────────────── */}
      {mobileOpen && (
        <div id="mobile-nav" className="lg:hidden border-t border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#121212] motion-safe:animate-fade-in max-h-[calc(100dvh-3.5rem)] overscroll-contain overflow-y-auto pb-[env(safe-area-inset-bottom)]">
          <div className="px-6 py-5 space-y-1">

            {NAV_STRUCTURE.map(item => (
              item.href ? (
                <Link key={item.label} href={item.href}
                  aria-current={isActive(item.href) ? 'page' : undefined}
                  className="flex items-center min-h-12 text-sm font-medium text-neutral-700 dark:text-neutral-300 border-b border-neutral-100 dark:border-neutral-800"
                  onClick={() => setMobileOpen(false)}>
                  {item.label}
                </Link>
              ) : (
                <div key={item.label} className="border-b border-neutral-100 dark:border-neutral-800">
                  <button
                    onClick={() => toggleMobileSection(item.label)}
                    aria-expanded={!!mobileExpanded[item.label]}
                    className="flex items-center justify-between w-full min-h-12 text-sm font-medium text-neutral-700 dark:text-neutral-300"
                  >
                    {item.label}
                    <Chevron open={!!mobileExpanded[item.label]} />
                  </button>
                  {mobileExpanded[item.label] && (
                    <div className="pb-2 pl-3">
                      {item.dropdown.map(({ href, label }) => (
                        <Link key={href} href={href}
                          className="flex items-center min-h-11 text-sm text-neutral-600 dark:text-neutral-400"
                          onClick={() => setMobileOpen(false)}>
                          {label}
                        </Link>
                      ))}
                    </div>
                  )}
                </div>
              )
            ))}

            {/* Controls in mobile */}
            <div className="pt-4 flex items-center gap-2">
              <button onClick={toggleLang} aria-label={langLabel}
                className="min-h-11 px-3 -ml-3 text-xs font-mono font-bold text-neutral-600 dark:text-neutral-400">
                <span className={lang === 'it' ? 'text-neutral-900 dark:text-white underline underline-offset-4' : ''}>IT</span>
                <span aria-hidden="true" className="opacity-40 mx-1">|</span>
                <span lang="en" className={lang === 'en' ? 'text-neutral-900 dark:text-white underline underline-offset-4' : ''}>EN</span>
              </button>
              {mounted && (
                <button onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')} aria-label={themeLabel}
                  className="inline-flex items-center gap-2 min-h-11 px-3 text-xs font-mono text-neutral-600 dark:text-neutral-400">
                  <ThemeIcon dark={resolvedTheme === 'dark'} />
                  {resolvedTheme === 'dark' ? 'Chiaro' : 'Scuro'}
                </button>
              )}
            </div>

            {/* Auth mobile */}
            <div className="border-t border-neutral-200 dark:border-neutral-800 pt-4">
              {session?.user ? (
                <div>
                  <p className="text-xs font-mono text-neutral-600 dark:text-neutral-400 mb-1">{session.user.email}</p>
                  <Link href="/area-personale" className="flex items-center min-h-11 text-sm font-medium text-neutral-700 dark:text-neutral-300" onClick={() => setMobileOpen(false)}>
                    {t('nav.areaPersonale')}
                  </Link>
                  <Link href="/shop/ordini" className="flex items-center min-h-11 text-sm font-medium text-neutral-700 dark:text-neutral-300" onClick={() => setMobileOpen(false)}>
                    {t('shop.myOrders')}
                  </Link>
                  {(session.user.isAdmin || session.user.email === 'studenti@conservatorio.ch') && (
                    <Link href="/admin" className="flex items-center min-h-11 text-sm font-semibold text-ink-red dark:text-brand-red" onClick={() => setMobileOpen(false)}>
                      {t('nav.pannelloAdmin')}
                    </Link>
                  )}
                  <button onClick={() => signOut({ callbackUrl: '/' })}
                    className="flex items-center min-h-11 text-sm text-neutral-600 dark:text-neutral-400">
                    {t('nav.esci')}
                  </button>
                </div>
              ) : (
                <Link href="/accedi" className="flex items-center min-h-11 text-sm font-semibold text-ink-red dark:text-brand-red" onClick={() => setMobileOpen(false)}>
                  {t('nav.accedi')}
                </Link>
              )}
            </div>

          </div>
        </div>
      )}
      <div className="spectrum-bar" aria-hidden="true" />
    </header>
  )
}
