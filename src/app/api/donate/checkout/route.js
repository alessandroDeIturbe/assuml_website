// src/app/api/donate/checkout/route.js
// POST — crea sessione Stripe Checkout per donazioni esterne (no auth richiesta).
// Body: { amount: number (CHF, intero o decimale), name?: string, email?: string }

import { NextResponse } from 'next/server'
import { getStripe } from '@/lib/stripe'
import { prisma } from '@/lib/prisma'

const BASE_URL = process.env.NEXT_PUBLIC_BASE_URL ?? 'http://localhost:3000'

// Importi preset accettati (CHF). 0 = libero (min 1)
const MIN_AMOUNT = 1
const MAX_AMOUNT = 10_000

// ponytail: rate limit in memoria per processo/slot, Redis o Cloudflare rate limiting se serve limite globale
const hits = new Map()
function limited(ip) {
  const now = Date.now(), h = (hits.get(ip) ?? []).filter(t => now - t < 60_000)
  h.push(now); hits.set(ip, h)
  if (hits.size > 5000) hits.clear()
  return h.length > 5
}

export async function POST(req) {
  const ip = req.headers.get('cf-connecting-ip') ?? req.headers.get('x-forwarded-for')?.split(',')[0] ?? 'local'
  if (limited(ip)) return NextResponse.json({ error: 'Troppe richieste' }, { status: 429 })
  let body
  try { body = await req.json() } catch { return NextResponse.json({ error: 'Body non valido' }, { status: 400 }) }

  const { amount, name, email } = body ?? {}
  const parsedAmount = parseFloat(amount)

  if (!Number.isFinite(parsedAmount) || parsedAmount < MIN_AMOUNT || parsedAmount > MAX_AMOUNT) {
    return NextResponse.json(
      { error: `Importo non valido (min ${MIN_AMOUNT} CHF, max ${MAX_AMOUNT} CHF)` },
      { status: 422 }
    )
  }

  let stripe
  try { stripe = getStripe() } catch { return NextResponse.json({ error: 'Pagamenti non disponibili' }, { status: 503 }) }

  // Crea record Donation PENDING prima del redirect (idempotente su webhook)
  const donation = await prisma.donation.create({
    data: {
      amount:   parsedAmount,
      currency: 'CHF',
      email:    String(email ?? '').trim().slice(0, 200) || null,
      name:     String(name ?? '').trim().slice(0, 200)  || null,
      status:   'PENDING',
    },
    select: { id: true },
  })

  // Crea sessione Stripe
  let session
  try {
  session = await stripe.checkout.sessions.create({
    mode: 'payment',
    currency: 'chf',
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: 'chf',
          unit_amount: Math.round(parsedAmount * 100), // centesimi
          product_data: {
            name:        'Donazione ASSUML',
            description: 'Sostieni gli studenti del Conservatorio della Svizzera Italiana',
            images:      [`${BASE_URL}/assets/quadrata.jpg`],
          },
        },
      },
    ],
    customer_email:    String(email ?? '').trim() || undefined,
    metadata:          { donationId: donation.id },
    success_url:       `${BASE_URL}/sostienici/grazie?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url:        `${BASE_URL}/sostienici?cancelled=1`,
    submit_type:       'donate',
    // Twint è disponibile automaticamente se abilitato nel Stripe Dashboard per CHF
    payment_method_types: ['card'],
  })
  } catch (e) {
    console.error('[donate]', e?.message)
    await prisma.donation.delete({ where: { id: donation.id } }).catch(() => {})
    return NextResponse.json({ error: 'Pagamento non disponibile' }, { status: 502 })
  }

  return NextResponse.json({ url: session.url }, { status: 201 })
}
