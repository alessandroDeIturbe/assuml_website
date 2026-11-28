import Link  from 'next/link'
import Image from 'next/image'
import StaffBand from '@/components/mixed/StaffBand'

const COLS = [
  {
    title: 'Portale',
    links: [
      { href: '/appunti',      label: 'Appunti & Dispense' },
      { href: '/appunti/upload', label: 'Carica materiale' },
      { href: '/shop',         label: 'Shop ASSUML' },
    ],
  },
  {
    title: 'Associazione',
    links: [
      { href: '/associazione', label: 'Chi siamo' },
      { href: '/eventi',       label: 'Eventi' },
      { href: '/ramificazioni',label: 'Festival Ramificazioni' },
      { href: '/convenzioni',  label: 'Convenzioni' },
    ],
  },
  {
    title: 'Risorse',
    links: [
      { href: '/guida',        label: 'Guida per lo studente' },
      { href: '/cisiamo',      label: 'CiSiamo Podcast' },
      { href: '/sostienici',   label: 'Sostienici' },
      { href: '/contatti',     label: 'Contatti' },
    ],
  },
]

export default function Footer() {
  return (
    <footer className="bg-white dark:bg-[#121212]">
      <div className="spectrum-bar" aria-hidden="true" />
      <div className="max-w-6xl mx-auto px-6 pt-8 text-neutral-900 dark:text-white">
        <StaffBand className="w-full h-auto" />
      </div>
      <div className="max-w-6xl mx-auto px-6 py-8 md:py-10">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-x-6 gap-y-10 lg:gap-10">

          {/* Brand */}
          <div className="col-span-2 lg:col-span-1 space-y-3">
            <div className="flex items-center gap-3">
              <div className="relative w-10 h-10 shrink-0">
                <Image src="/imgs/logos/assuml_logo.png" alt="" fill className="object-contain" sizes="40px" />
              </div>
              <span className="font-black text-xl tracking-tight font-display text-neutral-900 dark:text-white">ASSUML</span>
            </div>
            <p className="text-xs font-mono text-neutral-600 dark:text-neutral-400 leading-relaxed">
              Associazione Studenti<br />
              Conservatorio della<br />
              Svizzera Italiana
            </p>
            <a href="mailto:studenti@conservatorio.ch"
              className="inline-block py-1.5 break-all text-xs font-mono text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white transition-colors duration-150 underline underline-offset-4">
              studenti@conservatorio.ch
            </a>
          </div>

          {/* Link columns */}
          {COLS.map(col => (
            <nav key={col.title} aria-label={col.title}>
              <h2 className="text-sm font-bold text-neutral-900 dark:text-white mb-3">{col.title}</h2>
              <ul>
                {col.links.map(({ href, label }) => (
                  <li key={href}>
                    <Link href={href}
                      className="inline-block py-2 text-sm text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white transition-colors duration-150">
                      {label}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>

        {/* Bottom bar */}
        <div className="mt-8 pt-4 border-t border-neutral-200 dark:border-neutral-800 flex flex-wrap items-center justify-between gap-4">
          <p className="text-xs font-mono tabular-nums text-neutral-600 dark:text-neutral-400">
            © {new Date().getFullYear()} ASSUML — Tutti i diritti riservati
          </p>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
            <Link href="/privacy" className="inline-flex min-h-11 items-center text-xs font-mono text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white hover:underline underline-offset-4 transition-colors duration-150">
              Privacy
            </Link>
            <Link href="/termini" className="inline-flex min-h-11 items-center text-xs font-mono text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white hover:underline underline-offset-4 transition-colors duration-150">
              Termini
            </Link>
            <a href="https://www.youtube.com/@CiSIamoPodcast" target="_blank" rel="noopener noreferrer"
              className="inline-flex min-h-11 items-center text-xs font-mono text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white hover:underline underline-offset-4 transition-colors duration-150">
              YouTube<span className="sr-only"> (si apre in una nuova scheda)</span>
            </a>
            <a href="https://open.spotify.com/show/67aZjwavqo0YFM4he8NE4i" target="_blank" rel="noopener noreferrer"
              className="inline-flex min-h-11 items-center text-xs font-mono text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white hover:underline underline-offset-4 transition-colors duration-150">
              Spotify<span className="sr-only"> (si apre in una nuova scheda)</span>
            </a>
          </div>
        </div>
      </div>
    </footer>
  )
}
