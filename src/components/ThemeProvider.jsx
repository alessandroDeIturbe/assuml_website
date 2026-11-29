'use client'
import { ThemeProvider as NextThemesProvider } from 'next-themes'
import { SessionProvider } from 'next-auth/react'
import { LanguageProvider } from '@/contexts/LanguageContext'

export default function ThemeProvider({ lang = 'it', children }) {
  return (
    <SessionProvider>
      <LanguageProvider initialLang={lang}>
        <NextThemesProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
          {children}
        </NextThemesProvider>
      </LanguageProvider>
    </SessionProvider>
  )
}
