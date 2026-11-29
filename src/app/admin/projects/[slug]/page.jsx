import Link from 'next/link'
import { redirect } from 'next/navigation'
import { prisma } from '@/lib/prisma'
import { adminSession } from '@/lib/adminguard'
import { AdminHeader, btnLink } from '@/components/admin/parts'
import ProjectEditor from './ProjectEditor'

export const dynamic = 'force-dynamic'

// Editor dei due progetti storici: le pagine pubbliche /cisiamo e /ramificazioni leggono questi JSON
const SLUGS = {
  cisiamo:       'CiSIamo Podcast',
  ramificazioni: 'Festival Ramificazioni',
}

export async function generateMetadata({ params }) {
  const { slug } = await params
  return { title: `Editor — ${SLUGS[slug] ?? slug} — ASSUML` }
}

export default async function ProjectAdminPage({ params }) {
  // ruolo ADMIN come tutte le pagine admin e come la sua API (requireAdmin)
  await adminSession()
  const { slug } = await params
  if (!Object.hasOwn(SLUGS, slug)) redirect(`/admin/progetti/${encodeURIComponent(slug)}`)

  const project = await prisma.project.findUnique({ where: { slug } })
  const content = project?.content ?? {}

  return (
    <>
      <AdminHeader title={SLUGS[slug]}>
        <Link href="/admin/progetti" className={btnLink}>← Progetti</Link>
        <a href={`/${slug}`} target="_blank" rel="noopener noreferrer" className={btnLink}>Vedi la pagina ↗</a>
      </AdminHeader>
      <div className="px-4 sm:px-8 py-8 max-w-3xl">
        <ProjectEditor slug={slug} initialContent={content} />
      </div>
    </>
  )
}
