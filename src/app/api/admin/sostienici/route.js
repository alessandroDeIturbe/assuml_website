// PATCH (solo admin): quote sostenitore e testo del pop-up della pagina /sostienici, nella riga Project 'sostienici'
import { saveSettings } from '@/lib/settingsapi'
import { SUPPORT_SLUG, normalizeSupport } from '@/lib/sostienici.mjs'

export async function PATCH(req) {
  return saveSettings(req, SUPPORT_SLUG, normalizeSupport)
}
