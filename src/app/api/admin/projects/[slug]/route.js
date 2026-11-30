// PATCH (solo admin): salva un progetto { content, expectedUpdatedAt }, validato e con controllo di versione. Vale per tutti, cisiamo e ramificazioni compresi.
// Nessun GET: le pagine pubbliche leggono il DB sul server (src/components/ProjectPage.jsx).
import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireAdmin } from '@/lib/auth'
import { readCapped } from '@/lib/adminutil.mjs'
import { SLUG_RE, MAX_PROJECT_BYTES, normalizeProject, RESERVED } from '@/lib/projects.mjs'
import { STATUTO_SLUG } from '@/lib/statuto.mjs'

const fail = (status, error) => NextResponse.json({ error }, { status })

export async function PATCH(req, { params }) {
  const session = await requireAdmin()
  if (session instanceof Response) return session

  const { slug } = await params
  if (typeof slug !== 'string' || !SLUG_RE.test(slug)) return fail(422, 'Slug non valido')
  if (RESERVED.has(slug)) return fail(403, slug === STATUTO_SLUG ? 'Lo statuto si gestisce dalla pagina Statuto' : 'Queste impostazioni si gestiscono dalla loro pagina admin')

  const bytes = await readCapped(req.body, MAX_PROJECT_BYTES)
  if (!bytes) return fail(413, 'Contenuto troppo grande')
  let body
  try { body = JSON.parse(new TextDecoder().decode(bytes)) } catch { return fail(400, 'Body non valido') }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return fail(422, 'Contenuto non valido')

  const norm = normalizeProject(body.content)
  if (!norm.ok) return fail(422, norm.error)
  const at = new Date(typeof body.expectedUpdatedAt === 'string' ? body.expectedUpdatedAt : NaN)
  if (Number.isNaN(at.getTime())) return fail(422, 'expectedUpdatedAt mancante')
  // scrittura solo se nessuno ha salvato nel frattempo
  const r = await prisma.project.updateMany({ where: { slug, updatedAt: at }, data: { content: norm.value } })
  if (r.count === 0) {
    const exists = await prisma.project.findUnique({ where: { slug }, select: { slug: true } })
    return exists ? fail(409, 'Il progetto è stato modificato da un altro admin: ricarica la pagina') : fail(404, 'Progetto non trovato')
  }
  const row = await prisma.project.findUnique({ where: { slug }, select: { content: true, updatedAt: true } })
  return NextResponse.json({ content: row.content, updatedAt: new Date(row.updatedAt).toISOString() })
}
