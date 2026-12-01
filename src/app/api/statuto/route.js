// Statuto pubblico: la versione attuale come allegato PDF. Senza versioni caricate rimanda al PDF storico in /public/documents.
import { GetObjectCommand } from '@aws-sdk/client-s3'
import { prisma } from '@/lib/prisma'
import { getS3, BUCKET } from '@/lib/minio'
import { STATUTO_SLUG, STATUTO_FALLBACK, parseStatuto, currentVersion } from '@/lib/statuto.mjs'

export async function GET() {
  const row = await prisma.project.findUnique({ where: { slug: STATUTO_SLUG }, select: { content: true } }).catch(() => null)
  const cur = currentVersion(parseStatuto(row?.content))
  // redirect relativo: dietro proxy e tunnel l'host interno non è quello pubblico
  if (!cur) return new Response(null, { status: 302, headers: { Location: STATUTO_FALLBACK, 'Cache-Control': 'no-store' } })
  try {
    const obj = await getS3().send(new GetObjectCommand({ Bucket: BUCKET(), Key: cur.key }))
    const day = cur.uploadedAt.slice(0, 10).replace(/[^0-9-]/g, '')
    return new Response(obj.Body.transformToWebStream(), {
      headers: {
        'Content-Type':           'application/pdf',
        'Content-Disposition':    `attachment; filename="statuto-assuml-${day}.pdf"`,
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control':          'no-cache',
        ...(obj.ContentLength != null ? { 'Content-Length': String(obj.ContentLength) } : {}),
      },
    })
  } catch (e) {
    console.error('[statuto] get failed:', e?.name)
    return Response.json({ error: 'Statuto non disponibile: riprova più tardi' }, { status: 502 })
  }
}
