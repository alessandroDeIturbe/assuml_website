// PATCH /api/admin/reorder — { kind, ids }: salva l'ordine deciso trascinando le voci. Solo admin, tutto o niente (una transazione).
// kind: member | guida | shop | convention (id delle righe) oppure project (slug). Valori di order 10, 20, 30…
import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireAdmin } from '@/lib/auth'
import { readCapped } from '@/lib/adminutil.mjs'
import { parseReorder, orderValues } from '@/lib/reorder.mjs'

const fail = (status, error) => NextResponse.json({ error }, { status })
const missing = () => Object.assign(new Error('voce mancante'), { missing: true })

export async function PATCH(req) {
  const session = await requireAdmin()
  if (session instanceof Response) return session
  const bytes = await readCapped(req.body, 64 * 1024)
  if (!bytes) return fail(413, 'Richiesta troppo grande')
  let body
  try { body = JSON.parse(new TextDecoder().decode(bytes)) } catch { return fail(400, 'Body non valido') }
  const p = parseReorder(body)
  if (!p.ok) return fail(422, p.error)
  const values = orderValues(p.ids)
  try {
    await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${'reorder:' + p.kind}))`
      for (const { id, order } of values) {
        if (p.kind === 'project') {
          // cambia solo order nel JSON: il resto del contenuto resta com'è (anche righe non ancora migrate)
          const row = await tx.project.findUnique({ where: { slug: id }, select: { content: true } })
          if (!row) throw missing()
          const content = row.content && typeof row.content === 'object' && !Array.isArray(row.content) ? row.content : {}
          await tx.project.update({ where: { slug: id }, data: { content: { ...content, order } } })
        } else {
          const r = await tx[p.model].updateMany({ where: { id }, data: { order } })
          if (r.count === 0) throw missing()
        }
      }
    })
  } catch (e) {
    if (e?.missing) return fail(404, 'Una delle voci non esiste più: ricarica la pagina')
    throw e
  }
  return NextResponse.json({ ok: true, order: values })
}
