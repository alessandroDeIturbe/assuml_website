import { prisma } from '@/lib/prisma'
import { adminSession } from '@/lib/adminguard'
import NotesQueue from '@/components/admin/NotesQueue'

export const metadata = { title: 'Appunti da moderare — Admin ASSUML' }
export const dynamic = 'force-dynamic'

export default async function AdminNotesPage() {
  await adminSession()
  // dal più vecchio: è una coda
  const notes = await prisma.note.findMany({
    where:   { status: 'PENDING_APPROVAL' },
    orderBy: { createdAt: 'asc' },
    select: {
      id: true, title: true, description: true, price: true, currency: true, createdAt: true,
      author: { select: { name: true, email: true } },
    },
  })
  return <NotesQueue initialNotes={notes} now={Date.now()} />
}
