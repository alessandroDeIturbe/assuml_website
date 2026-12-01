import ProjectPage, { projectMetadata } from '@/components/ProjectPage'

export const dynamic = 'force-dynamic'

export async function generateMetadata() {
  return projectMetadata('cisiamo')
}

// Stesso template di /progetti/[slug]; il contenuto si modifica da /admin/progetti/cisiamo
export default function Page() {
  return <ProjectPage slug="cisiamo" />
}
