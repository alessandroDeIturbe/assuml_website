// Statuto dell'associazione (solo admin). POST: nuovo PDF come corpo grezzo application/pdf (max 10 MiB). PATCH: sceglie la versione attuale.
// Metadati nella riga Project 'statuto' (nessuna migrazione); file immutabili (PUT condizionale); nessuna versione si cancella.
import { NextResponse } from 'next/server'
import { createHash } from 'node:crypto'
import { PutObjectCommand } from '@aws-sdk/client-s3'
import { prisma } from '@/lib/prisma'
import { requireAdmin } from '@/lib/auth'
import { getS3, BUCKET } from '@/lib/minio'
import { matchesMagic } from '@/lib/filetype'
import { reserve, clientIp, isLoopback } from '@/lib/ratelimit'
import { readCapped } from '@/lib/adminutil.mjs'
import { STATUTO_SLUG, MAX_STATUTO_BYTES, statutoKey, cleanPdfName, parseStatuto, addVersion, setCurrent, versionStamp } from '@/lib/statuto.mjs'

// ponytail: un caricamento alla volta per processo (al massimo 10 MiB in memoria); per più admin in parallelo servirebbe una coda
let busy = false
const LOCK = 'project:statuto'
const CONFLICT = 'Lo statuto è stato modificato da un altro admin: ricarica la pagina'
const fail = (status, error) => NextResponse.json({ error }, { status })

export async function POST(req) {
  const session = await requireAdmin()
  if (session instanceof Response) return session

  const type = String(req.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase()
  if (type !== 'application/pdf') return fail(415, 'Carica un file PDF')
  const len = Number(req.headers.get('content-length'))
  if (!Number.isFinite(len) || len <= 0) return fail(411, 'Dimensione del file mancante')
  if (len > MAX_STATUTO_BYTES) return fail(413, 'Il file supera 10 MB')
  // chiave IP separata da quella del login (i:<ip> è condivisa); un IP non fidato resta tale: vale solo il tetto per admin
  const ip = clientIp(req)
  if (!reserve(isLoopback(ip) ? ip : `statuto:${ip}`, `statuto:${session.user?.email ?? ''}`)) return fail(429, 'Troppi caricamenti: riprova tra 15 minuti')
  if (busy) return fail(429, 'Un altro caricamento è in corso: riprova tra poco')
  busy = true
  try {
    // il tetto vale anche se Content-Length mente: la lettura si ferma oltre 10 MiB
    const bytes = await readCapped(req.body, MAX_STATUTO_BYTES)
    if (!bytes) return fail(413, 'Il file supera 10 MB')
    const buf = Buffer.from(bytes)
    if (!matchesMagic('application/pdf', buf)) return fail(415, 'Il file non è un PDF valido')

    const expected = String(req.headers.get('x-expected-updated-at') ?? '')
    const before = await prisma.project.findUnique({ where: { slug: STATUTO_SLUG }, select: { updatedAt: true } })
    if (versionStamp(before) !== expected) return fail(409, CONFLICT)

    const sha256 = createHash('sha256').update(buf).digest('hex')
    const now = new Date()
    const key = statutoKey(now, sha256)
    try {
      await getS3().send(new PutObjectCommand({ Bucket: BUCKET(), Key: key, Body: buf, ContentType: 'application/pdf', ContentLength: buf.byteLength, IfNoneMatch: '*' }))
    } catch (e) {
      if (e?.$metadata?.httpStatusCode === 412) return fail(409, 'Lo stesso file è appena stato caricato: ricarica la pagina')
      console.error('[admin/statuto] put failed:', e?.name)
      return fail(502, 'Errore dello storage: riprova')
    }

    const version = { key, name: cleanPdfName(req.headers.get('x-file-name')), size: buf.byteLength, sha256, uploadedAt: now.toISOString(), uploadedBy: String(session.user?.email ?? '') }
    const row = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${LOCK}))`
      const cur = await tx.project.findUnique({ where: { slug: STATUTO_SLUG } })
      if (versionStamp(cur) !== expected) return null
      const content = addVersion(parseStatuto(cur?.content), version)
      return cur
        ? tx.project.update({ where: { slug: STATUTO_SLUG }, data: { content } })
        : tx.project.create({ data: { slug: STATUTO_SLUG, content } })
    })
    // conflitto dopo l'upload: il file resta nello storage senza puntatore (nessuna cancellazione automatica)
    if (!row) return fail(409, CONFLICT)
    return NextResponse.json({ state: parseStatuto(row.content), updatedAt: versionStamp(row) }, { status: 201 })
  } finally {
    busy = false
  }
}

export async function PATCH(req) {
  const session = await requireAdmin()
  if (session instanceof Response) return session

  const bytes = await readCapped(req.body, 4096)
  if (!bytes) return fail(413, 'Richiesta troppo grande')
  let body
  try { body = JSON.parse(new TextDecoder().decode(bytes)) } catch { return fail(400, 'Body non valido') }
  const key = typeof body?.key === 'string' ? body.key : ''
  const expected = typeof body?.expectedUpdatedAt === 'string' ? body.expectedUpdatedAt : null
  if (!key || expected === null) return fail(422, 'key ed expectedUpdatedAt obbligatori')

  const row = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${LOCK}))`
    const cur = await tx.project.findUnique({ where: { slug: STATUTO_SLUG } })
    if (versionStamp(cur) !== expected) return 'conflict'
    const next = setCurrent(parseStatuto(cur?.content), key)
    if (!next) return 'missing'
    return tx.project.update({ where: { slug: STATUTO_SLUG }, data: { content: next } })
  })
  if (row === 'conflict') return fail(409, CONFLICT)
  if (row === 'missing') return fail(404, 'Versione non trovata')
  return NextResponse.json({ state: parseStatuto(row.content), updatedAt: versionStamp(row) })
}
