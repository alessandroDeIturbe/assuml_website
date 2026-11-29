// Lingua scelta dal visitatore (cookie 'lang' scritto da LanguageContext). Solo componenti server.
import { cookies } from 'next/headers'
import { normLang } from '@/lib/i18n.mjs'

export async function getLang() {
  return normLang((await cookies()).get('lang')?.value)
}
