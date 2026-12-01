import { prisma } from '@/lib/prisma'
import { adminSession } from '@/lib/adminguard'
import GuidaPanel from '@/components/admin/GuidaPanel'

export const metadata = { title: 'Guida studente — Admin ASSUML' }
export const dynamic = 'force-dynamic'

export default async function AdminGuidaPage() {
  await adminSession()
  const sections = await prisma.guidaSection.findMany({ orderBy: [{ order: 'asc' }, { createdAt: 'asc' }] }).catch(() => [])
  return <GuidaPanel initialSections={sections} />
}
