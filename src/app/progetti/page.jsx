import Link from 'next/link'
import { prisma } from '@/lib/prisma'
import { listProjects } from '@/lib/projects.mjs'
import { getLang } from '@/lib/lang'
import { tFor } from '@/lib/dict'
import { pickLang } from '@/lib/i18n.mjs'

export const metadata = { title: 'Progetti — ASSUML' }
export const dynamic = 'force-dynamic'

export default async function ProjectsPage() {
  const lang = await getLang()
  const t = tFor(lang)
  const rows = await prisma.project.findMany({ select: { slug: true, content: true, updatedAt: true } }).catch(() => [])
  const items = listProjects(rows).filter(p => p.legacy || (p.published && !p.archived))
  return (
    <div className="max-w-6xl mx-auto px-6">
      <section className="py-20">
        <h1>{t('progetti.title')}</h1>
        <p className="mt-6 text-lg max-w-2xl leading-relaxed">{t('progetti.intro')}</p>
      </section>
      <section className="py-16">
        <ul className="border-y-2 border-neutral-900 dark:border-white divide-y-2 divide-neutral-900 dark:divide-white">
          {items.map(p => (
            <li key={p.slug}>
              <Link href={p.href} className="group flex items-center justify-between gap-6 py-6 min-h-11 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FF4D4D] focus-visible:outline-offset-2">
                <span className="min-w-0">
                  <span className="block font-display text-3xl font-extrabold text-neutral-900 dark:text-white break-words group-hover:underline underline-offset-4">{pickLang(p, 'name', lang)}</span>
                  {p.subtitle && <span className="block mt-1 text-neutral-600 dark:text-neutral-400">{pickLang(p, 'subtitle', lang)}</span>}
                </span>
                <span aria-hidden="true" className="text-2xl text-neutral-900 dark:text-white">→</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}
