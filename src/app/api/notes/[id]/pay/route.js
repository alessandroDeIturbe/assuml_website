// POST /api/notes/[id]/pay
// Flusso P2P: il compratore carica la ricevuta e crea un Purchase in PENDING_APPROVAL.
// Body: multipart/form-data con campo "receipt" (file) e campo "amount" (opzionale)

import { NextResponse }     from 'next/server'
import { auth }             from '@/lib/auth'
import { prisma }           from '@/lib/prisma'
import { PutObjectCommand } from '@aws-sdk/client-s3'
import { getS3, BUCKET } from '@/lib/minio'
import { matchesMagic } from '@/lib/filetype'

// ponytail: rate limit in memoria per processo (L2: evita lo scraping degli IBAN)
const hits = new Map()
const tooMany = (u) => { const n = Date.now(), h = (hits.get(u) ?? []).filter(t => n - t < 60_000); h.push(n); hits.set(u, h); if (hits.size > 5000) hits.clear(); return h.length > 20 }
import { nanoid }           from 'nanoid'

const MAX_PENDING_RECEIPTS = Number.isInteger(Number(process.env.RECEIPTS_MAX_PENDING)) && Number(process.env.RECEIPTS_MAX_PENDING) > 0 ? Number(process.env.RECEIPTS_MAX_PENDING) : 5   // valore errato = default, mai illimitato
const RECEIPT_PREFIX = 'payment-receipts'
const RECEIPT_TYPES = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }
// Limite per utente, per processo; fallisce chiuso se la tabella è piena.
const submissions = new Map()
function reserveSubmission(userId, now = Date.now()) {
  for (const [key, times] of submissions) if (now - times[times.length - 1] >= 900_000) submissions.delete(key)
  const times = (submissions.get(userId) ?? []).filter(t => now - t < 900_000)
  if (times.length >= 5 || (!submissions.has(userId) && submissions.size >= 5000)) return false
  times.push(now); submissions.set(userId, times)
  return true
}

// GET — coordinate di pagamento del venditore: solo utenti autenticati, note APPROVED a pagamento.
export async function GET(req, { params }) {
  const session = await auth()
  if (!session?.user) return NextResponse.json({ error: 'Non autenticato' }, { status: 401 })
  if (tooMany(session.user.id)) return NextResponse.json({ error: 'Troppe richieste' }, { status: 429 })
  const { id } = await params
  const note = await prisma.note.findFirst({
    where: { id, status: 'APPROVED', price: { gt: 0 } },
    select: { author: { select: { name: true, paymentInfo: true } } },
  })
  if (!note) return NextResponse.json({ error: 'Nota non trovata' }, { status: 404 })
  return NextResponse.json({ name: note.author.name, paymentInfo: note.author.paymentInfo }, { headers: { 'Cache-Control': 'no-store' } })
}

export async function POST(req, { params }) {
  const session = await auth()
  if (!session?.user) return NextResponse.json({ error: 'Non autenticato' }, { status: 401 })
  if (!reserveSubmission(session.user.id)) return NextResponse.json({ error: 'Troppi invii, riprova più tardi' }, { status: 429 })

  const { id: noteId } = await params
  const userId = session.user.id

  // 1) Corpo letto e validato PRIMA della transazione: un client lento non tiene una connessione DB né il lock advisory.
  let rcpt
  try {
    const form = await req.formData()
    const file = form.get('receipt')
    if (!file || typeof file === 'string') return NextResponse.json({ error: 'Ricevuta di pagamento obbligatoria' }, { status: 422 })
    const ext = RECEIPT_TYPES[file.type]
    if (!ext) return NextResponse.json({ error: 'Formato ricevuta non supportato' }, { status: 422 })
    if (file.size > 10 * 1024 * 1024) return NextResponse.json({ error: 'Ricevuta troppo grande' }, { status: 413 })
    const buf = Buffer.from(await file.arrayBuffer())
    if (!matchesMagic(file.type, buf)) return NextResponse.json({ error: 'Contenuto non coerente con il tipo dichiarato' }, { status: 415 })
    rcpt = { type: file.type, buf, ext }
  } catch (e) {
    console.error('[pay receipt upload]', e?.message)
    return NextResponse.json({ error: 'Errore caricamento ricevuta' }, { status: 502 })
  }

  // 2) Una transazione per utente (advisory lock): controllo stato, scrittura su S3 e scrittura DB non si sovrappongono.
  // Senza, N invii concorrenti passano tutti il controllo e scrivono N ricevute (fino a 10 MB ciascuna), con una sola riga Purchase.
  // Tetto DURABILE: al massimo MAX_PENDING_RECEIPTS ricevute in attesa di verifica per utente (vale su tutti i processi).
  // lock_timeout: chi aspetta il lock fallisce in fretta (429) invece di tenere una connessione del pool.
  const ref = { receiptKey: null }
  try {
    return await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SET LOCAL lock_timeout = '3s'`
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'pay:' + userId}))`
      const pending = await tx.purchase.count({ where: { userId, purchaseStatus: 'PENDING_APPROVAL' } })
      if (pending >= MAX_PENDING_RECEIPTS) return NextResponse.json({ error: 'Troppe ricevute in attesa di verifica: attendi l\'approvazione' }, { status: 429 })
      return submit(tx, noteId, userId, rcpt, ref)
    }, { timeout: 15_000, maxWait: 5_000 })
  } catch (e) {
    if (/55P03|lock timeout/i.test(`${e?.meta?.code ?? ''} ${e?.message ?? ''}`)) return NextResponse.json({ error: 'Invio già in corso: riprova tra qualche secondo' }, { status: 429 })
    // La transazione può fallire (timeout, commit) DOPO la scrittura su S3: tracciare la ricevuta per la riconciliazione.
    if (ref.receiptKey) console.error('[pay-reconciliation] transazione fallita dopo la scrittura S3; ricevuta forse orfana', JSON.stringify({ receiptKey: ref.receiptKey, userId, noteId, code: e?.code }))
    throw e
  }
}

// `prisma` è la transazione (tx) che mantiene il lock: tutto il corpo lavora dentro di essa.
async function submit(prisma, noteId, userId, rcpt, ref) {
  // Carica nota + dati venditore
  const note = await prisma.note.findUnique({
    where:  { id: noteId },
    select: {
      id: true, status: true, price: true, currency: true,
      author: { select: { id: true, name: true, paymentInfo: true } },
    },
  })
  if (!note)                      return NextResponse.json({ error: 'Nota non trovata' }, { status: 404 })
  if (note.status !== 'APPROVED') return NextResponse.json({ error: 'Nota non disponibile' }, { status: 403 })
  if (note.price === 0)           return NextResponse.json({ error: 'Usa /api/notes/purchase per note gratuite' }, { status: 400 })

  const existing = await prisma.purchase.findUnique({ where: { userId_noteId: { userId, noteId } }, select: { purchaseStatus: true } })
  if (existing?.purchaseStatus === 'ACTIVE') return NextResponse.json({ error: 'Nota già acquistata' }, { status: 409 })
  if (existing && existing.purchaseStatus !== 'PENDING_RECEIPT') return NextResponse.json({ error: 'Ricevuta già in attesa di verifica' }, { status: 409 })

  // Scrittura della ricevuta (già validata): la chiave è registrata in `ref` PRIMA del PUT per poterla tracciare se la transazione fallisce.
  const receiptKey = `${RECEIPT_PREFIX}/${userId}/${noteId}_${nanoid(10)}.${rcpt.ext}`
  ref.receiptKey = receiptKey
  try {
    await getS3().send(new PutObjectCommand({
      Bucket:      BUCKET(),
      Key:         receiptKey,
      Body:        rcpt.buf,
      ContentType: rcpt.type,
      IfNoneMatch: '*',
    }))
  } catch (e) {
    console.error('[pay receipt upload]', e?.message)
    return NextResponse.json({ error: 'Errore caricamento ricevuta' }, { status: 502 })
  }

  // Non riportare ad attesa un acquisto attivato dopo il controllo iniziale.
  let purchase
  try {
    if (existing) {
      const result = await prisma.purchase.updateMany({
        where: { userId, noteId, purchaseStatus: existing.purchaseStatus },
        data: { receiptKey, purchaseStatus: 'PENDING_APPROVAL', stripeId: `p2p_${nanoid(12)}` },
      })
      if (!result.count) {
        console.error('[pay-reconciliation] conflitto DB; ricevuta conservata', JSON.stringify({ receiptKey, userId, noteId }))
        return NextResponse.json({ error: 'Stato acquisto cambiato; riprova' }, { status: 409 })
      }
      purchase = { purchaseStatus: 'PENDING_APPROVAL' }
    } else {
      purchase = await prisma.purchase.create({ data: {
        userId, noteId,
        stripeId: `p2p_${nanoid(12)}`,
        amountPaid: note.price,
        currency: note.currency,
        purchaseStatus: 'PENDING_APPROVAL',
        receiptKey,
      }, select: { id: true, purchaseStatus: true } })
    }
  } catch (e) {
    // Un errore può arrivare dopo il commit: conservare sempre il file per riconciliazione.
    console.error('[pay-reconciliation] esito DB incerto; ricevuta conservata', JSON.stringify({ receiptKey, userId, noteId, code: e?.code }))
    if (e?.code === 'P2002') return NextResponse.json({ error: 'Stato acquisto cambiato; riprova' }, { status: 409 })
    throw e
  }

  return NextResponse.json({
    ok:      true,
    status:  purchase.purchaseStatus,
    message: 'Ricevuta inviata. L\'accesso sarà sbloccato dopo verifica dell\'admin.',
  }, { status: 201 })
}
