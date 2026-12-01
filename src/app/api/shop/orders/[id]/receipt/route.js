// POST /api/shop/orders/[id]/receipt — chi ha ordinato carica la ricevuta TWINT/bonifico (campo "receipt": PDF, JPEG, PNG, WebP, max 10 MB).
// Come il flusso P2P degli appunti: corpo letto e validato PRIMA della transazione, magic bytes, lock per utente, PUT condizionale.
import { NextResponse } from 'next/server'
import { auth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { PutObjectCommand } from '@aws-sdk/client-s3'
import { getS3, BUCKET } from '@/lib/minio'
import { matchesMagic } from '@/lib/filetype'
import { nanoid } from 'nanoid'
import { RECEIPT_TYPES, MAX_RECEIPT_BYTES, ORDER_ID_RE, shopReceiptKey } from '@/lib/shop.mjs'

const fail = (status, error) => NextResponse.json({ error }, { status })
// ponytail: limite per processo (5 invii ogni 15 minuti per utente); il tetto durevole è lo stato dell'ordine
const submissions = new Map()
function reserveSubmission(userId, now = Date.now()) {
  for (const [key, times] of submissions) if (now - times[times.length - 1] >= 900_000) submissions.delete(key)
  const times = (submissions.get(userId) ?? []).filter(t => now - t < 900_000)
  if (times.length >= 5 || (!submissions.has(userId) && submissions.size >= 5000)) return false
  times.push(now); submissions.set(userId, times)
  return true
}

export async function POST(req, { params }) {
  const session = await auth()
  const userId = session?.user?.id
  if (!userId) return fail(401, 'Non autenticato')
  const { id } = await params
  if (typeof id !== 'string' || !ORDER_ID_RE.test(id)) return fail(404, 'Ordine non trovato')

  let rcpt
  try {
    const form = await req.formData()
    const file = form.get('receipt')
    if (!file || typeof file === 'string') return fail(422, 'Ricevuta di pagamento obbligatoria')
    const ext = RECEIPT_TYPES[file.type]
    if (!ext) return fail(422, 'Formato non supportato: PDF, JPEG, PNG o WebP')
    if (file.size > MAX_RECEIPT_BYTES) return fail(413, 'Ricevuta troppo grande (massimo 10 MB)')
    const buf = Buffer.from(await file.arrayBuffer())
    if (!matchesMagic(file.type, buf)) return fail(415, 'Il contenuto non corrisponde al tipo di file')
    rcpt = { type: file.type, buf, ext }
  } catch (e) {
    console.error('[shop/receipt] lettura', e?.message)
    return fail(400, 'Caricamento non riuscito')
  }

  if (!reserveSubmission(userId)) return fail(429, 'Troppi invii: riprova più tardi')
  const ref = { key: null }
  try {
    return await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SET LOCAL lock_timeout = '3s'`
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'shop:' + userId}))`
      const order = await tx.shopOrder.findFirst({ where: { id, userId }, select: { status: true, method: true } })
      if (!order) return fail(404, 'Ordine non trovato')
      if (order.method !== 'MANUAL' || order.status !== 'PENDING_PAYMENT') return fail(409, 'Questo ordine non aspetta una ricevuta')
      const key = shopReceiptKey(userId, id, nanoid(10), rcpt.ext)
      ref.key = key
      try {
        await getS3().send(new PutObjectCommand({ Bucket: BUCKET(), Key: key, Body: rcpt.buf, ContentType: rcpt.type, IfNoneMatch: '*' }))
      } catch (e) {
        console.error('[shop/receipt] put', e?.name)
        return fail(502, 'Errore dello storage: riprova')
      }
      const r = await tx.shopOrder.updateMany({ where: { id, userId, status: 'PENDING_PAYMENT', method: 'MANUAL' }, data: { status: 'RECEIPT_SUBMITTED', receiptKey: key, note: null } })
      if (r.count === 0) {
        console.error('[shop-reconciliation] stato cambiato dopo la scrittura; ricevuta conservata', JSON.stringify({ key, id }))
        return fail(409, "Lo stato dell'ordine è cambiato: ricarica la pagina")
      }
      return NextResponse.json({ ok: true, status: 'RECEIPT_SUBMITTED' }, { status: 201 })
    }, { timeout: 15_000, maxWait: 5_000 })
  } catch (e) {
    if (/55P03|lock timeout/i.test(`${e?.meta?.code ?? ''} ${e?.message ?? ''}`)) return fail(429, 'Invio già in corso: riprova tra qualche secondo')
    if (ref.key) console.error('[shop-reconciliation] transazione fallita dopo la scrittura; ricevuta forse orfana', JSON.stringify({ key: ref.key, id }))
    throw e
  }
}
