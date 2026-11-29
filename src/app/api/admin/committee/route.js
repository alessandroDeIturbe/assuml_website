// GET /api/admin/committee — membri visibili (pubblica, ordinata) · POST — nuovo membro (solo admin)
import { NextResponse } from 'next/server'
import { prisma }       from '@/lib/prisma'
import { createItem }   from '@/lib/collectionapi'

export async function GET() {
  const members = await prisma.committeeMember.findMany({
    where:   { active: true },
    orderBy: [{ order: 'asc' }, { createdAt: 'asc' }],
  }).catch(() => [])
  return NextResponse.json(members)
}

export async function POST(req) {
  return createItem(req, 'member')
}
