import { prisma } from '@/lib/prisma'
import { adminSession } from '@/lib/adminguard'
import { STATUTO_SLUG, parseStatuto, versionStamp } from '@/lib/statuto.mjs'
import StatutoPanel from '@/components/admin/StatutoPanel'

export const metadata = { title: 'Statuto — Admin ASSUML' }
export const dynamic = 'force-dynamic'

export default async function AdminStatutoPage() {
  await adminSession()
  const row = await prisma.project.findUnique({ where: { slug: STATUTO_SLUG } })
  return <StatutoPanel initialState={parseStatuto(row?.content)} initialUpdatedAt={versionStamp(row)} />
}
