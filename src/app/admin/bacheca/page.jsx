import { prisma } from '@/lib/prisma'
import { adminSession } from '@/lib/adminguard'
import AnnouncementsPanel from '@/components/admin/AnnouncementsPanel'

export const metadata = { title: 'Bacheca — Admin ASSUML' }
export const dynamic = 'force-dynamic'

export default async function AdminBachecaPage() {
  await adminSession()
  const announcements = await prisma.announcement.findMany({
    where:   { active: true },
    orderBy: { createdAt: 'desc' },
    select:  { id: true, title: true, body: true, createdAt: true },
  })
  return <AnnouncementsPanel initialAnnouncements={announcements} />
}
