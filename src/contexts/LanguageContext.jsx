'use client'
import { createContext, useContext, useState, useCallback, useEffect, useMemo } from 'react'
import { useRouter } from 'next/navigation'
import { DICTS } from '@/lib/dict'
import { makeT, normLang } from '@/lib/i18n.mjs'

const LanguageContext = createContext({ lang: 'it', t: (k) => k, setLang: () => {} })

// La lingua sta nel cookie 'lang' (1 anno): le pagine server la leggono con getLang() (src/lib/lang.js).
// Cambiarla riscrive il cookie e ridisegna anche i componenti server (router.refresh).
export function LanguageProvider({ initialLang = 'it', children }) {
  const router = useRouter()
  const [lang, setLangState] = useState(normLang(initialLang))

  useEffect(() => { document.documentElement.lang = lang }, [lang])

  const t = useMemo(() => makeT(DICTS[lang], DICTS.it), [lang])

  const setLang = useCallback((next) => {
    const l = normLang(next)
    const secure = window.location.protocol === 'https:' ? '; secure' : ''
    document.cookie = `lang=${l}; path=/; max-age=31536000; samesite=lax${secure}`
    setLangState(l)
    router.refresh()
  }, [router])

  return (
    <LanguageContext.Provider value={{ lang, t, setLang }}>
      {children}
    </LanguageContext.Provider>
  )
}

export const useLang = () => useContext(LanguageContext)
