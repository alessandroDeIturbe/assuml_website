import { prisma } from '@/lib/prisma'
import { STATUTO_SLUG, parseStatuto, currentVersion } from '@/lib/statuto.mjs'

export const metadata = { title: 'Associazione — ASSUML' }
export const dynamic = 'force-dynamic'

export default async function AssociazionePage() {
  const committee = await prisma.committeeMember
    .findMany({ where: { active: true }, orderBy: [{ order: 'asc' }, { createdAt: 'asc' }] })
    .catch(() => [])
  const statutoRow = await prisma.project.findUnique({ where: { slug: STATUTO_SLUG }, select: { content: true } }).catch(() => null)
  const statuto = currentVersion(parseStatuto(statutoRow?.content))

  return (
    <div className="max-w-6xl mx-auto px-6">

      <section className="py-20">
        <h1>
          Chi siamo
        </h1>
        <p className="mt-6 text-lg max-w-2xl leading-relaxed">
          ASSUML è l'associazione che rappresenta gli studenti del Conservatorio della Svizzera Italiana.
          Promuove la vita culturale, studentesca e professionale all'interno e all'esterno del Conservatorio.
        </p>
      </section>

      {/* Visione */}
      <section className="band-ink py-14 md:py-20">
        <h2>Visione</h2>
        <blockquote className="pull-quote mt-8">
          Crediamo in una comunità musicale inclusiva, internazionale e interdisciplinare.
          Il nostro obiettivo è connettere gli studenti tra loro e con il tessuto culturale della Svizzera Italiana.
        </blockquote>
        <div className="space-y-4 text-white text-base leading-relaxed mt-8">
          <p>
            Attraverso il portale ASSUML, il podcast CiSiamo e gli eventi organizzati durante l'anno accademico,
            costruiamo uno spazio di condivisione e crescita professionale.
          </p>
        </div>
      </section>

      {/* Statuto */}
      <section className="py-16 border-b border-neutral-200 dark:border-neutral-800">
        <h2>Statuto</h2>
        <div className="mt-8 text-sm leading-relaxed space-y-3 max-w-2xl">
          <p>Lo statuto ufficiale dell'associazione regola la governance, i diritti e i doveri dei soci.</p>
          {statuto ? (
            <a
              href="/api/statuto"
              className="inline-block text-sm font-mono underline underline-offset-4 hover:text-[#00CFCF] transition"
            >
              Scarica lo statuto (PDF, versione del {new Date(statuto.uploadedAt).toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Zurich' })}) →
            </a>
          ) : (
            <a
              href="/documents/statuto_AS_v151208_def.pdf"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-block text-sm font-mono underline underline-offset-4 hover:text-[#00CFCF] transition"
            >
              Leggi lo statuto (PDF) →
            </a>
          )}
        </div>
      </section>

      {/* Comitato */}
      <section className="py-16 border-b border-neutral-200 dark:border-neutral-800">
        <h2>Comitato {new Date().getFullYear()}</h2>
        {committee.length === 0 ? (
          <p className="text-sm font-mono text-neutral-500 dark:text-neutral-500 mt-8">Informazioni sul comitato in aggiornamento.</p>
        ) : (
          <div className="mt-10 grid gap-0 divide-y divide-neutral-200 dark:divide-neutral-800">
            {committee.map(m => (
              <div key={m.id} className="py-6 grid grid-cols-[150px_1fr] gap-10 items-start border-b border-neutral-200 dark:border-neutral-800 last:border-0">
                <span className="font-display uppercase font-extrabold text-sm tracking-tighter text-neutral-900 dark:text-white" style={{ fontVariationSettings: "'wdth' 78" }}>
                  {m.role}
                </span>
                <div>
                  <span className="text-base font-semibold text-neutral-900 dark:text-white block">{m.name}</span>
                  {m.email && (
                    <a href={`mailto:${m.email}`}
                      className="text-xs font-mono text-neutral-500 dark:text-neutral-500 hover:text-[#00CFCF] transition mt-1 inline-block">
                      {m.email}
                    </a>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

    </div>
  )
}
