// Progetti (solo admin). GET: elenco (righe Project e i due progetti storici). POST: crea un progetto generico { name, slug? } come bozza.
import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireAdmin } from '@/lib/auth'
import { readCapped } from '@/lib/adminutil.mjs'
import { slugify, slugError, normalizeProject, listProjects } from '@/lib/projects.mjs'

const fail = (status, error) => NextResponse.json({ error }, { status })

export async function GET() {
  const session = await requireAdmin()
  if (session instanceof Response) return session
  const rows = await prisma.project.findMany({ select: { slug: true, content: true, updatedAt: true } })
  return NextResponse.json(listProjects(rows))
}

export async function POST(req) {
  const session = await requireAdmin()
  if (session instanceof Response) return session
  const bytes = await readCapped(req.body, 4096)
  if (!bytes) return fail(413, 'Richiesta troppo grande')
  let body
  try { body = JSON.parse(new TextDecoder().decode(bytes)) } catch { return fail(400, 'Body non valido') }
  const norm = normalizeProject({ name: body?.name })
  if (!norm.ok) return fail(422, norm.error)
  const slug = typeof body?.slug === 'string' && body.slug.trim() ? body.slug.trim() : slugify(norm.value.name)
  const bad = slugError(slug)
  if (bad) return fail(422, bad)
  try {
    const row = await prisma.project.create({ data: { slug, content: norm.value }, select: { slug: true, updatedAt: true } })
    return NextResponse.json({ slug: row.slug, updatedAt: new Date(row.updatedAt).toISOString() }, { status: 201 })
  } catch (e) {
    if (e?.code === 'P2002') return fail(409, 'Esiste già un progetto con questo slug')
    throw e
  }
}
