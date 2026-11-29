// GET /api/admin/guida — sezioni visibili (pubblica) · POST — nuova sezione (solo admin)
import { NextResponse } from 'next/server'
import { prisma }       from '@/lib/prisma'
import { createItem }   from '@/lib/collectionapi'

export async function GET() {
  const sections = await prisma.guidaSection.findMany({
    where:   { active: true },
    orderBy: [{ order: 'asc' }, { createdAt: 'asc' }],
  }).catch(() => [])
  return NextResponse.json(sections)
}

export async function POST(req) {
  return createItem(req, 'guida')
}
