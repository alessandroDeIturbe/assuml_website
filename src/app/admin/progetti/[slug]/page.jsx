import { notFound, redirect } from 'next/navigation'
import { prisma } from '@/lib/prisma'
import { adminSession } from '@/lib/adminguard'
import { normalizeProject } from '@/lib/projects.mjs'
import { ProjectForm } from '@/components/admin/ProjectsAdmin'

export const dynamic = 'force-dynamic'

export async function generateMetadata({ params }) {
  const { slug } = await params
  return { title: `Progetto ${slug} — Admin ASSUML` }
}

export default async function AdminProjectPage({ params }) {
  await adminSession()
  const { slug } = await params
  // lo statuto ha la sua pagina; tutti gli altri progetti (cisiamo e ramificazioni compresi) usano questo editor
  if (slug === 'statuto') redirect('/admin/statuto')
  if (slug === 'shop') redirect('/admin/shop')
  if (slug === 'sostienici') redirect('/admin/sostienici')
  const row = await prisma.project.findUnique({ where: { slug } })
  if (!row) notFound()
  const updatedAt = new Date(row.updatedAt).toISOString()
  return <ProjectForm key={updatedAt} slug={slug} initial={normalizeProject(row.content).value} initialUpdatedAt={updatedAt} />
}
