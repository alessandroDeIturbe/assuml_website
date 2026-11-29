import { auth, isAdminSession } from '@/lib/auth'
import { prisma }           from '@/lib/prisma'
import { GetObjectCommand, HeadObjectCommand } from '@aws-sdk/client-s3'
import { getS3, BUCKET }  from '@/lib/minio'

export async function GET(req, { params }) {
  const session = await auth()
  if (!session?.user) return new Response('Non autenticato', { status: 401 })

  const { id: noteId } = await params
  const userId  = session.user.id
  const isAdmin = isAdminSession(session)

  let note
  try {
    note = await prisma.note.findUnique({
      where:  { id: noteId },
      select: { fileKey: true, status: true, price: true, mimeType: true, fileEtag: true },
    })
  } catch (e) {
    console.error('[stream] prisma error:', e?.message)
    return new Response('Errore interno', { status: 500 })
  }

  if (!note) return new Response('Nota non trovata', { status: 404 })
  if (!isAdmin && note.status !== 'APPROVED')
    return new Response('Contenuto non disponibile', { status: 403 })

  if (!isAdmin && note.price > 0) {
    let purchase = null
    try {
      purchase = await prisma.purchase.findFirst({ where: { userId, noteId, purchaseStatus: 'ACTIVE' }, select: { id: true } })
    } catch (e) {
      console.error('[stream] purchase lookup error:', e?.message)
    }
    if (!purchase) return new Response('Acquisto richiesto', { status: 403 })
  }

  const s3     = getS3()
  const bucket = BUCKET()

  // Verifica esistenza oggetto prima di streammare
  let head
  try {
    head = await s3.send(new HeadObjectCommand({ Bucket: bucket, Key: note.fileKey }))
    // note approvate prima dell'introduzione dell'ETag: lo fissa al primo accesso (trust-on-first-use)
    if (note.status === 'APPROVED' && !note.fileEtag) {
      await prisma.note.updateMany({ where: { id: noteId, fileEtag: null }, data: { fileEtag: head.ETag } })
      note.fileEtag = head.ETag
    }
    // file modificato dopo l'approvazione: non servirlo
    if (note.fileEtag && head.ETag !== note.fileEtag)
      return new Response(JSON.stringify({ error: 'File non disponibile' }), { status: 409, headers: { 'Content-Type': 'application/json' } })
  } catch (e) {
    console.error('[stream] HeadObject failed:', e?.Code, e?.message)
    return new Response(
      JSON.stringify({ error: 'File non disponibile' }),
      { status: 404, headers: { 'Content-Type': 'application/json' } }
    )
  }

  try {
    const obj  = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: note.fileKey, IfMatch: note.fileEtag || head.ETag }))
    const mime = note.mimeType ?? 'application/pdf'
    // transformToWebStream() converte SdkStreamMixin in ReadableStream Web API.
    // Se non disponibile (env non-Node), bufferizza come fallback.
    let stream
    if (typeof obj.Body?.transformToWebStream === 'function') {
      stream = obj.Body.transformToWebStream()
    } else if (typeof obj.Body?.transformToByteArray === 'function') {
      stream = await obj.Body.transformToByteArray()
    } else {
      stream = obj.Body
    }

    return new Response(stream, {
      headers: {
        'Content-Type':           mime,
        'Content-Disposition':    'inline',
        'Cache-Control':          'no-store, max-age=0',
        'X-Frame-Options':        'SAMEORIGIN',
        'X-Content-Type-Options': 'nosniff',
        ...(isAdmin ? { 'X-File-Etag': head.ETag } : {}),
      },
    })
  } catch (e) {
    console.error('[stream] GetObject failed:', e?.Code, e?.message)
    if (e?.$metadata?.httpStatusCode === 412) return new Response(JSON.stringify({ error: 'File non disponibile' }), { status: 409, headers: { 'Content-Type': 'application/json' } })
    return new Response(
      JSON.stringify({ error: 'Errore storage' }),
      { status: 502, headers: { 'Content-Type': 'application/json' } }
    )
  }
}
