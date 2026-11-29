// PUT — upload same-origin verso lo storage privato (unico percorso di upload, anche in produzione).
// Accetta solo la chiave di una nota PENDING_APPROVAL dell'utente; tipo da Note.mimeType; dimensione limitata.
import { NextResponse } from 'next/server'
import { auth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { PutObjectCommand } from '@aws-sdk/client-s3'
import { getS3, BUCKET } from '@/lib/minio'
import { matchesMagic } from '@/lib/filetype'

// ponytail: contatore in memoria per processo; limita la memoria (N×25 MB) per utente
const inflight = new Map()

const MAX_BYTES = 25 * 1024 * 1024

export async function PUT(req) {
  const session = await auth()
  if (!session?.user) return NextResponse.json({ error: 'Non autenticato' }, { status: 401 })

  const key = new URL(req.url).searchParams.get('key')
  if (!key) return NextResponse.json({ error: 'key mancante' }, { status: 400 })

  const len = Number(req.headers.get('content-length'))
  if (!Number.isFinite(len) || len <= 0) return NextResponse.json({ error: 'Content-Length richiesto' }, { status: 411 })
  if (len > MAX_BYTES) return NextResponse.json({ error: 'File troppo grande' }, { status: 413 })

  // Solo file ancora in moderazione e dell'autore: i file approvati sono immutabili.
  const note = await prisma.note.findFirst({
    where: { fileKey: key, authorId: session.user.id, status: 'PENDING_APPROVAL' },
    select: { mimeType: true },
  })
  if (!note) return NextResponse.json({ error: 'Percorso non autorizzato' }, { status: 403 })

  const uid = session.user.id
  if ((inflight.get(uid) ?? 0) >= 2) return NextResponse.json({ error: 'Troppi upload in corso' }, { status: 429 })
  inflight.set(uid, (inflight.get(uid) ?? 0) + 1)
  try {
    const buf = Buffer.from(await req.arrayBuffer())
    if (buf.byteLength > MAX_BYTES) return NextResponse.json({ error: 'File troppo grande' }, { status: 413 })
    if (!matchesMagic(note.mimeType, buf)) return NextResponse.json({ error: 'Contenuto non coerente con il tipo dichiarato' }, { status: 415 })
    // Scrittura atomica solo se la chiave non esiste: mai sovrascrivere il file visionato.
    await getS3().send(new PutObjectCommand({ Bucket: BUCKET(), Key: key, Body: buf, ContentType: note.mimeType, ContentLength: buf.byteLength, IfNoneMatch: '*' }))
    return NextResponse.json({ ok: true })
  } catch (e) {
    console.error('[proxy upload]', e?.name, e?.message)
    return NextResponse.json({ error: 'Upload fallito' }, { status: 502 })
  } finally {
    inflight.set(uid, inflight.get(uid) - 1)
  }
}
