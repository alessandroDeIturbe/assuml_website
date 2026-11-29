import Link from 'next/link'
import { notFound } from 'next/navigation'
import { prisma } from '@/lib/prisma'
import { getLang } from '@/lib/lang'
import { tFor } from '@/lib/dict'
import { pickLang, dateLocale } from '@/lib/i18n.mjs'
import { imageUrl } from '@/lib/collections.mjs'

export const dynamic = 'force-dynamic'

// Solo eventi visibili; un id fuori formato non arriva al DB
async function load(id) {
  if (typeof id !== 'string' || !id || id.length > 64) return null
  return prisma.event.findFirst({ where: { id, active: true } }).catch(() => null)
}

export async function generateMetadata({ params }) {
  const { id } = await params
  const [ev, lang] = await Promise.all([load(id), getLang()])
  return { title: ev ? `${pickLang(ev, 'title', lang)} — ASSUML` : 'Evento — ASSUML' }
}

export default async function EventoPage({ params }) {
  const { id } = await params
  const [ev, lang] = await Promise.all([load(id), getLang()])
  if (!ev) notFound()
  const t = tFor(lang)
  const title = pickLang(ev, 'title', lang)
  const tipo = pickLang(ev, 'tipo', lang)
  const desc = pickLang(ev, 'description', lang)
  const when = new Date(ev.date).toLocaleString(dateLocale(lang), { dateStyle: 'full', timeStyle: 'short', timeZone: 'Europe/Zurich' })
  const imgs = (ev.images ?? []).map(imageUrl).filter(Boolean)

  return (
    <div className="max-w-6xl mx-auto px-6">
      <section className="py-20">
        <Link href="/eventi" className="inline-flex min-h-11 items-center text-sm font-semibold underline underline-offset-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FF4D4D] focus-visible:outline-offset-2">← {t('eventi.back')}</Link>
        <h1>{title}</h1>
        <p className="mt-6 text-lg">{when}{ev.luogo ? ` · ${ev.luogo}` : ''}</p>
        {tipo && <p className="mt-2 text-sm font-mono uppercase tracking-widest">{tipo}</p>}
      </section>

      {imgs.length > 0 && (
        <section className="py-12 border-b border-neutral-200 dark:border-neutral-800">
          <ul className="grid gap-4 sm:grid-cols-2">
            {imgs.map((src, i) => (
              <li key={src} className={i === 0 ? 'sm:col-span-2' : ''}>
                <img src={src} alt={t('eventi.photo', { title, n: i + 1 })} loading={i === 0 ? 'eager' : 'lazy'} className="w-full aspect-[16/9] object-cover bg-neutral-100 dark:bg-neutral-800" />
              </li>
            ))}
          </ul>
        </section>
      )}

      {desc && (
        <section className="py-16">
          <div className="max-w-2xl text-lg leading-relaxed whitespace-pre-line">{desc}</div>
        </section>
      )}
    </div>
  )
}
