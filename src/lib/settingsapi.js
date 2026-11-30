// Impostazioni salvate in una riga Project con slug riservato (Sostienici, Shop), come lo statuto: nessuna migrazione.
// PATCH { content, expectedUpdatedAt }: solo admin, corpo con tetto, validazione, controllo di versione sotto advisory lock.
import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireAdmin } from '@/lib/auth'
import { readCapped } from '@/lib/adminutil.mjs'
import { versionStamp } from '@/lib/statuto.mjs'

const fail = (status, error) => NextResponse.json({ error }, { status })

// expectedUpdatedAt = '' quando la riga non esiste ancora (prima configurazione)
export async function saveSettings(req, slug, normalizeFn) {
  const session = await requireAdmin()
  if (session instanceof Response) return session
  const bytes = await readCapped(req.body, 64 * 1024)
  if (!bytes) return fail(413, 'Richiesta troppo grande')
  let body
  try { body = JSON.parse(new TextDecoder().decode(bytes)) } catch { return fail(400, 'Body non valido') }
  const expected = typeof body?.expectedUpdatedAt === 'string' ? body.expectedUpdatedAt : null
  if (expected === null) return fail(422, 'expectedUpdatedAt mancante')
  const norm = normalizeFn(body?.content)
  if (!norm.ok) return fail(422, norm.error)
  const row = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'project:' + slug}))`
    const cur = await tx.project.findUnique({ where: { slug } })
    if (versionStamp(cur) !== expected) return null
    return cur
      ? tx.project.update({ where: { slug }, data: { content: norm.value } })
      : tx.project.create({ data: { slug, content: norm.value } })
  })
  if (!row) return fail(409, 'Modificate da un altro admin nel frattempo: ricarica la pagina')
  return NextResponse.json({ content: row.content, updatedAt: versionStamp(row) })
}
