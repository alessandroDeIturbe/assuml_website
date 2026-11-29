import { prisma } from '@/lib/prisma'
import { adminSession } from '@/lib/adminguard'
import EventsPanel from '@/components/admin/EventsPanel'

export const metadata = { title: 'Eventi — Admin ASSUML' }
export const dynamic = 'force-dynamic'

export default async function AdminEventsPage() {
  await adminSession()
  const events = await prisma.event.findMany({ where: { active: true }, orderBy: { date: 'asc' } }).catch(() => [])
  return <EventsPanel initialEvents={events} now={Date.now()} />
}
