// GET /api/health — readiness reale: query DB (modelli del client di QUESTA release: fallisce se lo schema non è compatibile) + HeadBucket sullo storage.
// Usato da deploy/bg.sh prima di ogni switch/rollback. Nessun dettaglio verso l'esterno.
import { NextResponse } from 'next/server'
import { S3Client, HeadBucketCommand } from '@aws-sdk/client-s3'
import { prisma } from '@/lib/prisma'

export const dynamic = 'force-dynamic'
const within = (p, ms = 5000) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))])

async function dbOk() {
  try {
    await within(Promise.all([
      prisma.$queryRaw`SELECT 1`,
      prisma.user.findFirst({ select: { id: true } }),
      prisma.note.findFirst(),
      prisma.purchase.findFirst(),
    ]))
    return true
  } catch { return false }
}
async function storageOk() {
  try {
    const { MINIO_ENDPOINT, MINIO_ACCESS_KEY, MINIO_SECRET_KEY, MINIO_BUCKET } = process.env
    if (!MINIO_ENDPOINT || !MINIO_ACCESS_KEY || !MINIO_SECRET_KEY || !MINIO_BUCKET) return false
    const s3 = new S3Client({ endpoint: MINIO_ENDPOINT, region: 'us-east-1', forcePathStyle: true, credentials: { accessKeyId: MINIO_ACCESS_KEY, secretAccessKey: MINIO_SECRET_KEY } })
    await within(s3.send(new HeadBucketCommand({ Bucket: MINIO_BUCKET })))
    return true
  } catch { return false }
}

export async function GET() {
  const [db, storage] = await Promise.all([dbOk(), storageOk()])
  const ok = db && storage
  return NextResponse.json({ ok, db, storage }, { status: ok ? 200 : 503, headers: { 'Cache-Control': 'no-store' } })
}
