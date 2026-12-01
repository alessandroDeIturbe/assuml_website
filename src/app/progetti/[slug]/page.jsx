import { redirect } from 'next/navigation'
import ProjectPage, { projectMetadata } from '@/components/ProjectPage'
import { ALIASES } from '@/lib/projects.mjs'

export const dynamic = 'force-dynamic'

export async function generateMetadata({ params }) {
  const { slug } = await params
  return projectMetadata(slug)
}

// cisiamo e ramificazioni restano sul loro indirizzo storico (link esterni, QR, footer): /progetti/<slug> porta lì
export default async function Page({ params }) {
  const { slug } = await params
  if (Object.hasOwn(ALIASES, slug)) redirect(ALIASES[slug])
  return <ProjectPage slug={slug} />
}
