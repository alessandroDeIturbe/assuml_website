import test from 'node:test'
import assert from 'node:assert/strict'
import Stripe from 'stripe'
import { verifyWebhook, getStripe } from '../src/lib/stripe.js'

process.env.STRIPE_SECRET_KEY = 'sk_test_mock'
const payload = JSON.stringify({ id: 'evt_1', type: 'checkout.session.completed', data: { object: {} } })
const sign = (secret) => new Stripe('sk_test_mock').webhooks.generateTestHeaderString({ payload, secret })

test('segreto vuoto/mancante: firma forgiata con chiave vuota RIFIUTATA', () => {
  for (const s of ['', undefined, 'abc']) assert.throws(() => verifyWebhook(payload, sign(''), s), /non configurato/)
})
test('firma assente o errata rifiutata', () => {
  assert.throws(() => verifyWebhook(payload, null, 'whsec_ok'))
  assert.throws(() => verifyWebhook(payload, sign('whsec_altro'), 'whsec_ok'))
})
test('firma corretta accettata', () => {
  assert.equal(verifyWebhook(payload, sign('whsec_ok'), 'whsec_ok').id, 'evt_1')
})
test('chiave live rifiutata senza STRIPE_ALLOW_LIVE; chiave assente rifiutata', () => {
  process.env.STRIPE_SECRET_KEY = 'sk_live_x'
  assert.throws(() => getStripe(), /live/)
  delete process.env.STRIPE_SECRET_KEY
  assert.throws(() => getStripe(), /STRIPE_SECRET_KEY/)
})
