import Link from 'next/link'
import { prisma } from '@/lib/prisma'
import { adminSession } from '@/lib/adminguard'
import { AdminHeader, SectionTitle, Tag, btn, btnLink, hintCls, mutedCls, ruleCls } from '@/components/admin/parts'
import { listProjects } from '@/lib/projects.mjs'
import { NewProjectForm, ProjectsOrder } from '@/components/admin/ProjectsAdmin'

export const metadata = { title: 'Progetti — Admin ASSUML' }
export const dynamic = 'force-dynamic'

const day = (d) => (d ? new Date(d).toLocaleDateString('it-IT', { timeZone: 'Europe/Zurich' }) : 'mai')

function Row({ p }) {
  const state = p.archived ? <Tag kind="plain">Archiviato</Tag>
    : p.published ? <Tag kind="ok">Pubblicato</Tag>
    : <Tag kind="wait">Bozza</Tag>
  return (
    <li className={`flex flex-wrap items-center justify-between gap-3 py-3 border-b ${ruleCls}`}>
      <div className="min-w-0">
        <p className="font-semibold text-neutral-900 dark:text-white break-words">{p.name} {state}</p>
        <p className={`text-[13px] ${mutedCls}`}>{p.href} · modificato: {day(p.updatedAt)}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Link href={p.editHref} className={btn}>Modifica<span className="sr-only"> {p.name}</span></Link>
        {p.published && !p.archived && (
          <a href={p.href} target="_blank" rel="noopener noreferrer" className={btnLink}>Vedi ↗<span className="sr-only"> la pagina di {p.name}</span></a>
        )}
      </div>
    </li>
  )
}

export default async function AdminProjectsPage() {
  await adminSession()
  const rows = await prisma.project.findMany({ select: { slug: true, content: true, updatedAt: true } })
  const all = listProjects(rows)
  const active = all.filter(p => !p.archived)
  const archived = all.filter(p => p.archived)
  return (
    <>
      <AdminHeader title="Progetti">
        <a href="/progetti" target="_blank" rel="noopener noreferrer" className={btnLink}>Vedi la pagina pubblica ↗</a>
      </AdminHeader>
      <div className="px-4 sm:px-8 py-8 space-y-10 max-w-4xl">
        <section aria-labelledby="pj-list">
          <SectionTitle id="pj-list">Progetti</SectionTitle>
          <ProjectsOrder initial={active.map(p => ({ slug: p.slug, name: p.name, href: p.href, editHref: p.editHref, published: p.published, day: day(p.updatedAt) }))} />
        </section>
        <section id="nuovo" aria-labelledby="pj-new">
          <SectionTitle id="pj-new">Nuovo progetto</SectionTitle>
          <p className={`mb-4 ${hintCls}`}>Il progetto nasce come bozza: compare sul sito solo quando lo pubblichi.</p>
          <NewProjectForm />
        </section>
        {archived.length > 0 && (
          <section aria-labelledby="pj-arch">
            <SectionTitle id="pj-arch">Archiviati</SectionTitle>
            <ul className={`border-t ${ruleCls}`}>{archived.map(p => <Row key={p.slug} p={p} />)}</ul>
          </section>
        )}
      </div>
    </>
  )
}
