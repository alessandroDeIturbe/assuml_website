import { prisma } from '@/lib/prisma'
import { adminSession } from '@/lib/adminguard'
import ConvenzioniPanel from '@/components/admin/ConvenzioniPanel'

export const metadata = { title: 'Convenzioni — Admin ASSUML' }
export const dynamic = 'force-dynamic'

export default async function AdminConvenzioniPage() {
  await adminSession()
  const convenzioni = await prisma.convention.findMany({ where: { active: true }, orderBy: { createdAt: 'desc' } }).catch(() => [])
  return <ConvenzioniPanel initialConvenzioni={convenzioni} />
}
