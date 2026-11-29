import { prisma } from '@/lib/prisma'
import { adminSession } from '@/lib/adminguard'
import CommitteePanel from '@/components/admin/CommitteePanel'

export const metadata = { title: 'Comitato — Admin ASSUML' }
export const dynamic = 'force-dynamic'

export default async function AdminCommitteePage() {
  await adminSession()
  const committee = await prisma.committeeMember.findMany({ where: { active: true }, orderBy: [{ order: 'asc' }, { createdAt: 'asc' }] }).catch(() => [])
  return <CommitteePanel initialCommittee={committee} />
}
