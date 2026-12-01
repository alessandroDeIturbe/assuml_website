// Dizionari completi it/en: base (src/locales/it.json, en.json) più un file per pagina in src/locales/pages/<ns>.json
import it from '@/locales/it.json'
import en from '@/locales/en.json'
import footer from '@/locales/pages/footer.json'
import bacheca from '@/locales/pages/bacheca.json'
import associazione from '@/locales/pages/associazione.json'
import eventi from '@/locales/pages/eventi.json'
import convenzioni from '@/locales/pages/convenzioni.json'
import guida from '@/locales/pages/guida.json'
import shop from '@/locales/pages/shop.json'
import sostienici from '@/locales/pages/sostienici.json'
import contatti from '@/locales/pages/contatti.json'
import progetti from '@/locales/pages/progetti.json'
import upload from '@/locales/pages/upload.json'
import nota from '@/locales/pages/nota.json'
import area from '@/locales/pages/area.json'
import accedi from '@/locales/pages/accedi.json'
import pay from '@/locales/pages/pay.json'
import legal from '@/locales/pages/legal.json'
import { makeT, mergePages, normLang } from '@/lib/i18n.mjs'

const PAGES = { footer, bacheca, associazione, eventi, convenzioni, guida, shop, sostienici, contatti, progetti, upload, nota, area, accedi, pay, legal }

export const DICTS = { it: mergePages(it, PAGES, 'it'), en: mergePages(en, PAGES, 'en') }

// Traduttore per le pagine server: const t = tFor(await getLang())
export function tFor(lang) {
  const l = normLang(lang)
  return makeT(DICTS[l], DICTS.it)
}
