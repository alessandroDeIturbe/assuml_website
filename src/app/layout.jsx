import './globals.css'
import { Inter, JetBrains_Mono } from 'next/font/google'
import Navbar      from '@/components/Navbar'
import Footer      from '@/components/Footer'
import ThemeProvider from '@/components/ThemeProvider'

const sans = Inter({ subsets: ['latin'], weight: ['400', '500', '600', '700', '900'], variable: '--font-sans', display: 'swap' })
const mono = JetBrains_Mono({ subsets: ['latin'], variable: '--font-mono', display: 'swap' })

export const metadata = {
  title:       'ASSUML — Associazione Studenti Conservatorio della Svizzera Italiana',
  description: 'Portale studenti ASSUML: appunti, podcast CiSiamo, donazioni.',
}

export default function RootLayout({ children }) {
  return (
    <html lang="it" suppressHydrationWarning className={`${sans.variable} ${mono.variable}`}>
      <body className="bg-white dark:bg-[#121212] text-neutral-900 dark:text-neutral-100">
        <a href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[60] focus:bg-neutral-900 focus:text-white focus:px-4 focus:py-2">
          Vai al contenuto
        </a>
        <ThemeProvider>
          <Navbar />
          <main id="main" className="pt-14 min-h-screen">
            {children}
          </main>
          <Footer />
        </ThemeProvider>
      </body>
    </html>
  )
}
