// Immagini del sito (comitato, eventi, convenzioni, guida, shop). POST solo admin: corpo grezzo image/jpeg|png|webp, max 5 MiB.
// Chiave decisa dal server: img/<sha256>.<ext> (stesso file = stessa chiave). PUT condizionale: un oggetto non si sovrascrive mai.
import { NextResponse } from 'next/server'
import { createHash } from 'node:crypto'
import { PutObjectCommand } from '@aws-sdk/client-s3'
import { requireAdmin } from '@/lib/auth'
import { getS3, BUCKET } from '@/lib/minio'
import { matchesMagic } from '@/lib/filetype'
import { readCapped } from '@/lib/adminutil.mjs'
import { IMG_TYPES, MAX_IMAGE_BYTES, imageKey, imageUrl } from '@/lib/collections.mjs'

// ponytail: al massimo 2 caricamenti insieme per processo (2 × 5 MiB in memoria); oltre servirebbe una coda
let inflight = 0
const fail = (status, error) => NextResponse.json({ error }, { status })

export async function POST(req) {
  const session = await requireAdmin()
  if (session instanceof Response) return session

  const type = String(req.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase()
  const ext = IMG_TYPES[type]
  if (!ext) return fail(415, 'Carica una foto JPEG, PNG o WebP')
  const len = Number(req.headers.get('content-length'))
  if (!Number.isFinite(len) || len <= 0) return fail(411, 'Dimensione del file mancante')
  if (len > MAX_IMAGE_BYTES) return fail(413, 'La foto supera 5 MB')
  if (inflight >= 2) return fail(429, 'Altri caricamenti in corso: riprova tra poco')
  inflight++
  try {
    // il tetto vale anche se Content-Length mente: la lettura si ferma oltre 5 MiB
    const bytes = await readCapped(req.body, MAX_IMAGE_BYTES)
    if (!bytes) return fail(413, 'La foto supera 5 MB')
    const buf = Buffer.from(bytes)
    if (!matchesMagic(type, buf)) return fail(415, 'Il file non è una foto valida del tipo dichiarato')
    const key = imageKey(createHash('sha256').update(buf).digest('hex'), ext)
    try {
      await getS3().send(new PutObjectCommand({ Bucket: BUCKET(), Key: key, Body: buf, ContentType: type, ContentLength: buf.byteLength, IfNoneMatch: '*' }))
    } catch (e) {
      // 412: lo stesso file (stessa impronta) è già nello storage, va bene così
      if (e?.$metadata?.httpStatusCode !== 412) {
        console.error('[admin/images] put failed:', e?.name)
        return fail(502, 'Errore dello storage: riprova')
      }
    }
    return NextResponse.json({ key, url: imageUrl(key) }, { status: 201 })
  } finally {
    inflight--
  }
}
