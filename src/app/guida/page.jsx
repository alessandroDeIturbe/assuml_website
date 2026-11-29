import { prisma } from '@/lib/prisma'

export const metadata = { title: 'Guida per lo Studente — ASSUML' }
export const dynamic = 'force-dynamic'

export default async function GuidaPage() {
  const dbSections = await prisma.guidaSection
    .findMany({ where: { active: true }, orderBy: [{ order: 'asc' }, { createdAt: 'asc' }] })
    .catch(() => [])

  const sezioni = dbSections

  return (
    <div className="max-w-6xl mx-auto px-6">

      <section className="py-20 border-b border-neutral-200 dark:border-neutral-800">
        <h1>
          Guida per lo Studente
        </h1>
        <p className="mt-6 text-base max-w-xl">
          Tutto quello che devi sapere per orientarti al Conservatorio della Svizzera Italiana e in ASSUML.
        </p>
      </section>

      {sezioni.length === 0 ? (
        <p className="py-16 text-sm font-mono text-neutral-500">Nessuna sezione pubblicata al momento.</p>
      ) : (
      <section className="py-16 space-y-0 divide-y divide-neutral-200 dark:divide-neutral-800">
        {sezioni.map((s, idx) => (
          <div
            key={s.titolo ?? s.id}
            className={`py-10 grid md:grid-cols-[280px_1fr] gap-8 ${idx === 1 ? 'band-tone2' : ''}`}
          >
            <h2 className="font-bold text-base leading-tight">
              {s.titolo}
            </h2>
            <div className="text-sm leading-relaxed whitespace-pre-line">
              {s.corpo}
            </div>
          </div>
        ))}
      </section>
      )}

    </div>
  )
}
