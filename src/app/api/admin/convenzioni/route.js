// GET /api/admin/convenzioni — convenzioni visibili (pubblica) · POST — nuova convenzione (solo admin)
import { NextResponse } from 'next/server'
import { prisma }       from '@/lib/prisma'
import { createItem }   from '@/lib/collectionapi'

export async function GET() {
  const items = await prisma.convention.findMany({
    where:   { active: true },
    orderBy: { createdAt: 'desc' },
  }).catch(() => [])
  return NextResponse.json(items)
}

export async function POST(req) {
  return createItem(req, 'convention')
}
