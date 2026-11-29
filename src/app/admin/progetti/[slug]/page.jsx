import { notFound, redirect } from 'next/navigation'
import { prisma } from '@/lib/prisma'
import { adminSession } from '@/lib/adminguard'
import { LEGACY, normalizeProject } from '@/lib/projects.mjs'
import { ProjectForm } from '@/components/admin/ProjectsAdmin'

export const dynamic = 'force-dynamic'

export async function generateMetadata({ params }) {
  const { slug } = await params
  return { title: `Progetto ${slug} — Admin ASSUML` }
}

export default async function AdminProjectPage({ params }) {
  await adminSession()
  const { slug } = await params
  // i due storici hanno il loro editor; lo statuto la sua pagina
  if (Object.hasOwn(LEGACY, slug)) redirect(`/admin/projects/${slug}`)
  if (slug === 'statuto') redirect('/admin/statuto')
  const row = await prisma.project.findUnique({ where: { slug } })
  if (!row) notFound()
  const updatedAt = new Date(row.updatedAt).toISOString()
  return <ProjectForm key={updatedAt} slug={slug} initial={normalizeProject(row.content).value} initialUpdatedAt={updatedAt} />
}
