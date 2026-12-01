// PATCH (solo admin): impostazioni dello shop (IBAN, TWINT, ritiro, metodi attivi), nella riga Project 'shop'
import { saveSettings } from '@/lib/settingsapi'
import { SHOP_SLUG, normalizeShopSettings } from '@/lib/shop.mjs'

export async function PATCH(req) {
  return saveSettings(req, SHOP_SLUG, normalizeShopSettings)
}
