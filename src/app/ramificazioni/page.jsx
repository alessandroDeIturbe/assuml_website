import ProjectPage, { projectMetadata } from '@/components/ProjectPage'

export const dynamic = 'force-dynamic'

export async function generateMetadata() {
  return projectMetadata('ramificazioni')
}

// Stesso template di /progetti/[slug]; il contenuto si modifica da /admin/progetti/ramificazioni
export default function Page() {
  return <ProjectPage slug="ramificazioni" />
}
