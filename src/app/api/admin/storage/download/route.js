import { requireAdmin } from '@/lib/auth'
import { GetObjectCommand, HeadObjectCommand } from '@aws-sdk/client-s3'
import { getS3, BUCKET } from '@/lib/minio'

// Download admin same-origin: lo storage S3 resta su loopback e non esce mai verso il browser (niente URL firmati).
// Solo admin; chiave validata (niente path traversal/segmenti vuoti); risposta SEMPRE come allegato opaco.
const KEY_RE = /^[A-Za-z0-9_.\-\/ ]{1,512}$/
const bad = (status, error) => Response.json({ error }, { status, headers: { 'Cache-Control': 'no-store' } })

export async function GET(req) {
  const session = await requireAdmin()
  if (session instanceof Response) return session

  const key = new URL(req.url).searchParams.get('key') ?? ''
  if (!KEY_RE.test(key) || key.split('/').some((p) => p === '' || p === '.' || p === '..')) return bad(400, 'Chiave non valida')

  const s3 = getS3(), Bucket = BUCKET()
  let head
  try {
    head = await s3.send(new HeadObjectCommand({ Bucket, Key: key }))
  } catch (e) {
    const missing = e?.$metadata?.httpStatusCode === 404 || e?.name === 'NotFound'
    if (!missing) console.error('[admin/download] head failed:', e?.Code ?? e?.name)
    return bad(missing ? 404 : 502, missing ? 'File non trovato' : 'Errore storage')
  }

  try {
    const obj = await s3.send(new GetObjectCommand({ Bucket, Key: key, IfMatch: head.ETag }))
    const name = key.split('/').pop().replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 100) || 'file'
    return new Response(obj.Body.transformToWebStream(), {
      headers: {
        'Content-Type':            'application/octet-stream',
        'Content-Disposition':     `attachment; filename="${name}"`,
        'X-Content-Type-Options':  'nosniff',
        'Cache-Control':           'no-store, max-age=0',
        ...(head.ContentLength != null ? { 'Content-Length': String(head.ContentLength) } : {}),
      },
    })
  } catch (e) {
    console.error('[admin/download] get failed:', e?.Code ?? e?.name)
    return bad(e?.$metadata?.httpStatusCode === 412 ? 409 : 502, e?.$metadata?.httpStatusCode === 412 ? 'File modificato durante la lettura' : 'Errore storage')
  }
}
