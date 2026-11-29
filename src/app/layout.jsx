import './globals.css'
import { Work_Sans, Archivo } from 'next/font/google'
import Navbar      from '@/components/Navbar'
import Footer      from '@/components/Footer'
import ThemeProvider from '@/components/ThemeProvider'
import ToneRoot      from '@/components/ToneRoot'
import { getLang }   from '@/lib/lang'
import { prisma } from '@/lib/prisma'
import { listProjects } from '@/lib/projects.mjs'

// Work Sans per tutto il testo, Archivo (con asse di larghezza) per i titoli
const sans    = Work_Sans({ subsets: ['latin'], variable: '--font-sans', display: 'swap' })
const display = Archivo({ subsets: ['latin'], axes: ['wdth'], variable: '--font-display', display: 'swap' })

export const metadata = {
  title:       'ASSUML — Associazione Studenti Conservatorio della Svizzera Italiana',
  description: 'Portale studenti ASSUML: appunti, podcast CiSiamo, donazioni.',
}

export default async function RootLayout({ children }) {
  const lang = await getLang()
  const rows = await prisma.project.findMany({ select: { slug: true, content: true, updatedAt: true } }).catch(() => [])
  const navProjects = listProjects(rows).filter(p => p.legacy || (p.published && !p.archived)).map(p => ({ slug: p.slug, href: p.href, name: p.name, name_en: p.name_en ?? '', legacy: p.legacy }))
  return (
    <html lang={lang} suppressHydrationWarning className={`${sans.variable} ${display.variable}`}>
      <body className="bg-white dark:bg-[#121212] text-neutral-900 dark:text-neutral-100">
        <a href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[60] focus:bg-neutral-900 focus:text-white focus:px-4 focus:py-2">
          {lang === 'en' ? 'Skip to content' : 'Vai al contenuto'}
        </a>
        <ThemeProvider lang={lang}>
          <ToneRoot>
            <Navbar projects={navProjects} />
            <main id="main" className="pt-14 min-h-screen">
              {children}
            </main>
            <Footer />
          </ToneRoot>
        </ThemeProvider>
      </body>
    </html>
  )
}
