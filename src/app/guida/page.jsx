import { prisma } from '@/lib/prisma'
import { getLang } from '@/lib/lang'
import { tFor } from '@/lib/dict'
import { pickLang } from '@/lib/i18n.mjs'
import { imageUrl } from '@/lib/collections.mjs'

export const metadata = { title: 'Guida per lo Studente — ASSUML' }
export const dynamic = 'force-dynamic'

export default async function GuidaPage() {
  const [sezioni, lang] = await Promise.all([
    prisma.guidaSection.findMany({ where: { active: true }, orderBy: [{ order: 'asc' }, { createdAt: 'asc' }] }).catch(() => []),
    getLang(),
  ])
  const t = tFor(lang)

  return (
    <div className="max-w-6xl mx-auto px-6">

      <section className="py-20 border-b border-neutral-200 dark:border-neutral-800">
        <h1>{t('guida.title')}</h1>
        <p className="mt-6 text-base max-w-xl">{t('guida.intro')}</p>
      </section>

      {sezioni.length === 0 ? (
        <p className="py-16 text-sm font-mono text-neutral-500">{t('guida.empty')}</p>
      ) : (
      <section className="py-16 space-y-0 divide-y divide-neutral-200 dark:divide-neutral-800">
        {sezioni.map((s, idx) => {
          const titolo = pickLang(s, 'titolo', lang)
          const imgs = (s.images ?? []).map(imageUrl).filter(Boolean)
          return (
            <div key={s.id} className={`py-10 grid md:grid-cols-[280px_1fr] gap-8 ${idx === 1 ? 'band-tone2' : ''}`}>
              <h2 className="font-bold text-base leading-tight">{titolo}</h2>
              <div className="space-y-6 min-w-0">
                <div className="text-sm leading-relaxed whitespace-pre-line">{pickLang(s, 'corpo', lang)}</div>
                {imgs.length > 0 && (
                  <ul className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {imgs.map((src, i) => (
                      <li key={src}><img src={src} alt={t('guida.photo', { title: titolo, n: i + 1 })} loading="lazy" className="w-full aspect-[4/3] object-cover bg-neutral-100 dark:bg-neutral-800" /></li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )
        })}
      </section>
      )}

    </div>
  )
}
