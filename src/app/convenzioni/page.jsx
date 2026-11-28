import { prisma } from '@/lib/prisma'

export const metadata = { title: 'Convenzioni — ASSUML' }
export const dynamic  = 'force-dynamic'

async function getConvenzioni() {
  try {
    return await prisma.convention.findMany({
      where:   { active: true },
      orderBy: { createdAt: 'desc' },
    })
  } catch { return [] }
}

export default async function ConvenzioniPage() {
  const items = await getConvenzioni()

  return (
    <div className="max-w-6xl mx-auto px-6">

      <section className="py-20 border-b border-neutral-200 dark:border-neutral-800">
        <h1 className="text-[clamp(2.25rem,12vw,3.75rem)] tracking-tight text-neutral-900 dark:text-white leading-none">
          Convenzioni
        </h1>
        <p className="mt-6 text-neutral-500 dark:text-neutral-400 text-base max-w-xl">
          Agevolazioni e sconti attivi per i soci ASSUML presso i partner esterni.
          Mostra la tessera o l'email istituzionale per usufruirne.
        </p>
      </section>

      <section className="py-16 divide-y divide-neutral-200 dark:divide-neutral-800">
        {items.length === 0 ? (
          <div className="py-24 text-center">
            <p className="font-mono text-sm">
              Nessuna convenzione attiva al momento.
            </p>
            <p className="font-mono text-xs mt-2">
              Le convenzioni vengono inserite dall'admin tramite il pannello di controllo.
            </p>
          </div>
        ) : (
          <>
            {items.map(item => (
              <div key={item.id} className="py-10 grid md:grid-cols-[1fr_1fr] gap-8 items-start">
                <div>
                  {item.imageKey && (
                    <div className="aspect-video bg-neutral-100 dark:bg-neutral-800 overflow-hidden mb-6">
                      <img
                        src={`/api/storage/img?key=${encodeURIComponent(item.imageKey)}`}
                        alt={item.title}
                        className="w-full h-full object-cover"
                      />
                    </div>
                  )}
                  <h3 className="font-display uppercase font-extrabold [font-variation-settings:'wdth'_78]">
                    {item.title}
                  </h3>
                </div>
                <div>
                  {item.subtitle && (
                    <p className="text-sm">{item.subtitle}</p>
                  )}
                </div>
              </div>
            ))}
          </>
        )}
      </section>

      <section className="band-ink py-14 md:py-20">
        <div className="max-w-4xl">
          <p className="text-sm text-white">
            Per aggiungere una convenzione:{' '}
            <a href="mailto:studenti@conservatorio.ch" className="underline hover:opacity-75 transition">
              studenti@conservatorio.ch
            </a>
          </p>
        </div>
      </section>
    </div>
  )
}
