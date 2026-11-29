// Lettura pubblica delle immagini del sito: SOLO img/<sha256>.<ext>. Appunti, ricevute e statuto non sono raggiungibili da qui.
import { GetObjectCommand } from '@aws-sdk/client-s3'
import { getS3, BUCKET } from '@/lib/minio'
import { IMG_NAME_RE, IMG_MIME } from '@/lib/collections.mjs'

const notFound = () => new Response('Not found', { status: 404, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } })

export async function GET(req, { params }) {
  const { name } = await params
  if (typeof name !== 'string' || !IMG_NAME_RE.test(name)) return notFound()
  try {
    const obj = await getS3().send(new GetObjectCommand({ Bucket: BUCKET(), Key: `img/${name}` }))
    return new Response(obj.Body.transformToWebStream(), {
      headers: {
        'Content-Type':            IMG_MIME[name.split('.').pop()],
        'X-Content-Type-Options':  'nosniff',
        'Content-Security-Policy': "default-src 'none'; sandbox",
        'Content-Disposition':     'inline',
        // il nome è l'impronta del contenuto: non cambia mai
        'Cache-Control':           'public, max-age=31536000, immutable',
        ...(obj.ContentLength != null ? { 'Content-Length': String(obj.ContentLength) } : {}),
      },
    })
  } catch (e) {
    if (e?.name === 'NoSuchKey' || e?.$metadata?.httpStatusCode === 404) return notFound()
    console.error('[img] get failed:', e?.name)
    return new Response('Storage error', { status: 502, headers: { 'Cache-Control': 'no-store' } })
  }
}
