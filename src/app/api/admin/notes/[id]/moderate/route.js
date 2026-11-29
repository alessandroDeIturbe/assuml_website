// src/app/api/admin/notes/[id]/moderate/route.js
// PATCH — solo ADMIN. Body: { action: 'approve' | 'reject', reason?: string }

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireAdmin } from '@/lib/auth'
import { HeadObjectCommand } from '@aws-sdk/client-s3'
import { getS3, BUCKET } from '@/lib/minio'

const ACTION_MAP = {
  approve: 'APPROVED',
  reject:  'REJECTED',
}

export async function PATCH(req, { params }) {
  // 1. Auth admin
  const session = await requireAdmin()
  if (session instanceof Response) return session

  const { id: noteId } = await params

  // 2. Parse body
  let body
  try { body = await req.json() } catch { return NextResponse.json({ error: 'Body non valido' }, { status: 400 }) }

  const { action, reason, expectedEtag } = body

  if (!ACTION_MAP[action]) {
    return NextResponse.json({ error: 'action deve essere "approve" o "reject"' }, { status: 422 })
  }

  // 3. Verifica esistenza nota
  const note = await prisma.note.findUnique({ where: { id: noteId }, select: { id: true, status: true, fileKey: true } })
  if (!note) return NextResponse.json({ error: 'Nota non trovata' }, { status: 404 })

  if (note.status !== 'PENDING_APPROVAL') return NextResponse.json({ error: 'Nota già moderata' }, { status: 409 })

  // all'approvazione fissa l'ETag del file visionato: modifiche successive bloccano lo stream
  let fileEtag = null
  if (action === 'approve') {
    // l'approvazione vale solo per il file che l'admin ha visionato (ETag letto da /stream)
    if (typeof expectedEtag !== 'string' || !expectedEtag) return NextResponse.json({ error: 'Visualizza il file prima di approvare' }, { status: 422 })
    try { fileEtag = (await getS3().send(new HeadObjectCommand({ Bucket: BUCKET(), Key: note.fileKey }))).ETag }
    catch { return NextResponse.json({ error: 'File non presente in storage' }, { status: 409 }) }
    if (fileEtag !== expectedEtag) return NextResponse.json({ error: 'Il file è cambiato dopo la visione: rivedilo' }, { status: 409 })
  }

  // 4. Aggiorna status
  // transizione atomica: solo da PENDING_APPROVAL (due admin concorrenti non si sovrascrivono)
  const r = await prisma.note.updateMany({
    where: { id: noteId, status: 'PENDING_APPROVAL' },
    data: {
      status:      ACTION_MAP[action],
      moderatedAt: new Date(),
      fileEtag,
      rejectNote:  action === 'reject' ? (String(reason ?? '').trim().slice(0, 500) || null) : null,
    },
  })
  if (r.count === 0) return NextResponse.json({ error: 'Nota già moderata' }, { status: 409 })
  const updated = await prisma.note.findUnique({ where: { id: noteId }, select: { id: true, status: true, moderatedAt: true } })

  return NextResponse.json(updated)
}
