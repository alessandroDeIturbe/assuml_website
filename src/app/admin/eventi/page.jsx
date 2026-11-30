import { prisma } from '@/lib/prisma'
import { adminSession } from '@/lib/adminguard'
import { listProjects } from '@/lib/projects.mjs'
import EventsPanel from '@/components/admin/EventsPanel'

export const metadata = { title: 'Eventi — Admin ASSUML' }
export const dynamic = 'force-dynamic'

export default async function AdminEventsPage() {
  await adminSession()
  const [events, rows] = await Promise.all([
    prisma.event.findMany({ orderBy: { date: 'asc' } }).catch(() => []),
    prisma.project.findMany({ select: { slug: true, content: true, updatedAt: true } }).catch(() => []),
  ])
  const projects = listProjects(rows).filter(p => !p.archived).map(p => ({ value: p.slug, label: p.published ? p.name : `${p.name} (bozza)` }))
  return <EventsPanel initialEvents={events} now={Date.now()} projects={projects} />
}
