// GET  — avvisi attivi (resta per compatibilità; il sito pubblico usa /api/announcements, fuori da Cloudflare Access)
// POST — crea un avviso (solo admin), con testo inglese facoltativo
import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireAdmin } from '@/lib/auth'

const SELECT = { id: true, title: true, title_en: true, body: true, body_en: true, createdAt: true }

export async function GET() {
  const items = await prisma.announcement.findMany({
    where:   { active: true },
    orderBy: { createdAt: 'desc' },
    select:  SELECT,
  })
  return NextResponse.json(items)
}

export async function POST(req) {
  const session = await requireAdmin()
  if (session instanceof Response) return session

  const { title, body, title_en, body_en } = await req.json().catch(() => ({}))
  if (typeof title !== 'string' || typeof body !== 'string' || !title.trim() || !body.trim())
    return NextResponse.json({ error: 'Titolo e testo obbligatori' }, { status: 422 })
  const en = (v) => (typeof v === 'string' && v.trim() ? v.trim() : null)
  if (title.trim().length > 200 || (en(title_en)?.length ?? 0) > 200) return NextResponse.json({ error: 'Titolo: massimo 200 caratteri' }, { status: 422 })
  if (body.trim().length > 5000 || (en(body_en)?.length ?? 0) > 5000) return NextResponse.json({ error: 'Testo: massimo 5000 caratteri' }, { status: 422 })

  // BUG-13: session.user.id con JWT può essere il sub Google, non il CUID DB.
  // Risolvi sempre dal DB per email per garantire la FK.
  const dbUser = await prisma.user.findUnique({
    where:  { email: session.user.email },
    select: { id: true },
  })
  if (!dbUser) return NextResponse.json({ error: 'Utente non trovato nel DB' }, { status: 500 })

  const item = await prisma.announcement.create({
    data: { title: title.trim(), body: body.trim(), title_en: en(title_en), body_en: en(body_en), authorId: dbUser.id },
    select: SELECT,
  })
  return NextResponse.json(item, { status: 201 })
}
