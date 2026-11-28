import Stripe from 'stripe'

let client
export function getStripe() {
  const key = process.env.STRIPE_SECRET_KEY
  if (!/^sk_(test|live)_.+/.test(key ?? '')) throw new Error('STRIPE_SECRET_KEY mancante o non valida')
  // chiavi live solo con consenso esplicito (anteprima/test devono usare sk_test_)
  if (key.startsWith('sk_live_') && process.env.STRIPE_ALLOW_LIVE !== '1') throw new Error('Chiave Stripe live non consentita')
  return (client ??= new Stripe(key, { apiVersion: '2024-04-10' }))
}

// Fail-closed: segreto vuoto/non whsec_ => errore (constructEvent accetta firme calcolate con chiave vuota).
export function verifyWebhook(raw, sig, secret) {
  if (!/^whsec_.+/.test(secret ?? '')) { const e = new Error('Webhook secret non configurato'); e.code = 'NO_SECRET'; throw e }
  if (!sig) throw new Error('Firma assente')
  return getStripe().webhooks.constructEvent(raw, sig, secret)
}

// Risposta d'errore uniforme: 503 se misconfigurato (Stripe ritenta), 400 se firma errata.
export const webhookError = (e) =>
  Response.json({ error: e.code === 'NO_SECRET' || /STRIPE_SECRET|live/.test(e.message) ? 'Webhook non configurato' : 'Firma non valida' },
    { status: e.code === 'NO_SECRET' || /STRIPE_SECRET|live/.test(e.message) ? 503 : 400 })
