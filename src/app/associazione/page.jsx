import { prisma } from '@/lib/prisma'
import { STATUTO_SLUG, parseStatuto, currentVersion } from '@/lib/statuto.mjs'
import { getLang } from '@/lib/lang'
import { tFor } from '@/lib/dict'
import { pickLang, dateLocale } from '@/lib/i18n.mjs'
import { imageUrl, initials } from '@/lib/collections.mjs'
import { SPECTRUM } from '@/lib/spectrum'

export const metadata = { title: 'Associazione — ASSUML' }
export const dynamic = 'force-dynamic'

const linkCls = 'inline-block text-sm font-mono underline underline-offset-4 hover:text-[#00CFCF] transition'

export default async function AssociazionePage() {
  const lang = await getLang()
  const t = tFor(lang)
  const committee = await prisma.committeeMember
    .findMany({ where: { active: true }, orderBy: [{ order: 'asc' }, { createdAt: 'asc' }] })
    .catch(() => [])
  const statutoRow = await prisma.project.findUnique({ where: { slug: STATUTO_SLUG }, select: { content: true } }).catch(() => null)
  const statuto = currentVersion(parseStatuto(statutoRow?.content))
  const statutoDate = statuto ? new Date(statuto.uploadedAt).toLocaleDateString(dateLocale(lang), { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Zurich' }) : ''

  return (
    <div className="max-w-6xl mx-auto px-6">

      <section className="py-20">
        <h1>{t('associazione.title')}</h1>
        <p className="mt-6 text-lg max-w-2xl leading-relaxed">{t('associazione.intro')}</p>
      </section>

      {/* Visione */}
      <section className="band-ink py-14 md:py-20">
        <h2 className="text-2xl md:text-3xl break-words">{t('associazione.vision')}</h2>
        <blockquote className="pull-quote mt-8">{t('associazione.quote')}</blockquote>
        <div className="space-y-4 text-white text-base leading-relaxed mt-8">
          <p>{t('associazione.visionText')}</p>
        </div>
      </section>

      {/* Statuto */}
      <section className="py-16 border-b border-neutral-200 dark:border-neutral-800">
        <h2 className="text-2xl md:text-3xl break-words">{t('associazione.statute')}</h2>
        <div className="mt-8 text-sm leading-relaxed space-y-3 max-w-2xl">
          <p>{t('associazione.statuteText')}</p>
          {statuto ? (
            <a href="/api/statuto" className={linkCls}>{t('associazione.download', { date: statutoDate })}</a>
          ) : (
            <a href="/documents/statuto_AS_v151208_def.pdf" target="_blank" rel="noopener noreferrer" className={linkCls}>{t('associazione.read')}</a>
          )}
        </div>
      </section>

      {/* Comitato: griglia a filetti a tutta larghezza, celle tutte uguali (nessuna carica più grande delle altre).
          Ritratti 4:5 al naturale; senza foto: iniziali su campo di tono con mezzitoni.
          Email su una riga (V7): 13 px su tutta la larghezza della cella; 1 colonna sotto 768 px (ritratto 128 px accanto al nome),
          2 da 768, 3 da 1024: spazio utile ≥ 283 px, l'email più lunga (40 caratteri) ne misura circa 275. <wbr> per andare a capo alla @ se serve. */}
      <section className="py-16" aria-labelledby="comitato">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <h2 id="comitato" className="text-2xl md:text-3xl break-words">{t('associazione.committee', { year: new Date().getFullYear() })}</h2>
          {committee.length > 0 && <p className="text-sm font-semibold tabular-nums">{t('associazione.committeeCount', { n: committee.length })}</p>}
        </div>
        {committee.length === 0 ? (
          <p className="text-sm mt-8">{t('associazione.committeeEmpty')}</p>
        ) : (
          <ul className="rule-grid mt-10 md:grid-cols-2 lg:grid-cols-3">
            {committee.map((m, i) => {
              const photo = imageUrl(m.photoKey)
              return (
                <li key={m.id} className="grid grid-cols-[8rem_minmax(0,1fr)] md:flex md:flex-col">
                  {photo ? (
                    <div className="relative aspect-[4/5] overflow-hidden bg-neutral-100 dark:bg-neutral-800">
                      <img src={photo} alt="" loading={i < 4 ? 'eager' : 'lazy'} className="absolute inset-0 w-full h-full object-cover" />
                    </div>
                  ) : (
                    <div className="mm-dots relative aspect-[4/5] overflow-hidden" style={{ background: SPECTRUM[(i * 2) % SPECTRUM.length] }}>
                      <span aria-hidden="true" className="absolute inset-0 flex items-center justify-center font-display font-black uppercase leading-none text-[#0A0A0A] [font-variation-settings:'wdth'_62] text-[clamp(3rem,11vw,6rem)]">{initials(m.name)}</span>
                    </div>
                  )}
                  <div className="min-w-0 self-center p-4 md:self-auto md:p-5 space-y-1">
                    <p className="text-[13px] font-semibold uppercase tracking-wide">{pickLang(m, 'role', lang)}</p>
                    <p className="font-display font-extrabold leading-tight break-words text-neutral-900 dark:text-white text-lg md:text-xl">{m.name}</p>
                  </div>
                  {m.email && (
                    <p className="col-span-2 px-4 pb-4 md:mt-auto md:px-5 md:pb-5">
                      <a href={`mailto:${m.email}`} className="inline-flex min-h-11 items-center text-[13px] underline underline-offset-4 [overflow-wrap:anywhere] hover:opacity-75 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FF4D4D] focus-visible:outline-offset-2">
                        <span>{m.email.split('@')[0]}<wbr />@{m.email.split('@').slice(1).join('@')}</span>
                      </a>
                    </p>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </section>

    </div>
  )
}
