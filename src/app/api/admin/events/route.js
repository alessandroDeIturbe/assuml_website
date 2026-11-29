// GET /api/admin/events — eventi visibili (pubblica) · POST — nuovo evento (solo admin)
import { NextResponse } from 'next/server'
import { prisma }       from '@/lib/prisma'
import { createItem }   from '@/lib/collectionapi'

export async function GET() {
  const events = await prisma.event.findMany({
    where:   { active: true },
    orderBy: { date: 'asc' },
  }).catch(() => [])
  return NextResponse.json(events)
}

export async function POST(req) {
  return createItem(req, 'event')
}
