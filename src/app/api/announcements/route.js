// GET /api/announcements — avvisi attivi per il sito pubblico (Bacheca). Sola lettura, nessun dato personale.
import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'

export async function GET() {
  const items = await prisma.announcement.findMany({
    where:   { active: true },
    orderBy: { createdAt: 'desc' },
    take:    1,
    select:  { id: true, title: true, title_en: true, body: true, body_en: true, createdAt: true },
  }).catch(() => [])
  return NextResponse.json(items, { headers: { 'Cache-Control': 'no-store' } })
}
