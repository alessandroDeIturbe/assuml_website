import Link from 'next/link'
import { prisma } from '@/lib/prisma'
import { adminSession } from '@/lib/adminguard'
import { AdminHeader, SectionTitle, Tag, btn, btnLink, hintCls, mutedCls, ruleCls, focusRing } from '@/components/admin/parts'
import { ageLabel, isLate, plural, LATE_HOURS } from '@/lib/adminutil.mjs'

export const metadata = { title: 'Da fare — Admin ASSUML' }
export const dynamic = 'force-dynamic'

const shortDate = (d) => new Date(d).toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit' })

export default async function AdminHome() {
  await adminSession()
  const now = new Date()
  const [notesCount, oldestNote, receiptsCount, oldestReceipt, annCount, lastAnn, nextEvent, convCount, guidaCount, committeeCount] = await Promise.all([
    prisma.note.count({ where: { status: 'PENDING_APPROVAL' } }),
    prisma.note.findFirst({ where: { status: 'PENDING_APPROVAL' }, orderBy: { createdAt: 'asc' }, select: { createdAt: true } }),
    prisma.purchase.count({ where: { purchaseStatus: 'PENDING_APPROVAL' } }),
    prisma.purchase.findFirst({ where: { purchaseStatus: 'PENDING_APPROVAL' }, orderBy: { purchasedAt: 'asc' }, select: { purchasedAt: true } }),
    prisma.announcement.count({ where: { active: true } }),
    prisma.announcement.findFirst({ where: { active: true }, orderBy: { createdAt: 'desc' }, select: { createdAt: true } }),
    prisma.event.findFirst({ where: { active: true, date: { gte: now } }, orderBy: { date: 'asc' }, select: { title: true, date: true } }).catch(() => null),
    prisma.convention.count({ where: { active: true } }).catch(() => 0),
    prisma.guidaSection.count({ where: { active: true } }).catch(() => 0),
    prisma.committeeMember.count({ where: { active: true } }).catch(() => 0),
  ])

  const queues = [
    { href: '/admin/appunti', title: 'Appunti da moderare', n: notesCount, oldest: oldestNote?.createdAt, what: 'il più vecchio caricato', extra: '', go: 'Inizia revisione', empty: 'Nessun appunto da moderare. I nuovi caricamenti compaiono qui.' },
    { href: '/admin/acquisti', title: 'Ricevute da verificare', n: receiptsCount, oldest: oldestReceipt?.purchasedAt, what: 'la più vecchia avviata', extra: " · il compratore aspetta l'accesso", go: 'Verifica', empty: 'Nessuna ricevuta da verificare.' },
  ]

  const contents = [
    { label: 'Bacheca', info: `${plural(annCount, 'avviso attivo', 'avvisi attivi')}${lastAnn ? ` · ultimo pubblicato il ${shortDate(lastAnn.createdAt)}` : ''}`, href: '/admin/bacheca#nuovo', action: 'Nuovo avviso', primary: true },
    { label: 'Eventi', info: nextEvent ? `prossimo: «${nextEvent.title}», ${shortDate(nextEvent.date)}` : 'nessun evento in programma', href: '/admin/eventi#nuovo', action: 'Nuovo evento', primary: true },
    { label: 'Convenzioni', info: plural(convCount, 'attiva', 'attive'), href: '/admin/convenzioni', action: 'Gestisci' },
    { label: 'Guida studente', info: guidaCount ? plural(guidaCount, 'sezione', 'sezioni') : 'nessuna sezione: la pagina usa il testo predefinito', href: '/admin/guida', action: 'Gestisci' },
    { label: 'Comitato', info: plural(committeeCount, 'membro', 'membri'), href: '/admin/comitato', action: 'Gestisci' },
  ]

  return (
    <>
      <AdminHeader title="Da fare" />
      <div className="px-4 sm:px-8 py-8 space-y-10">
        <section aria-labelledby="h-coda">
          <SectionTitle id="h-coda">Coda</SectionTitle>
          <ul>
            {queues.map(q => {
              const late = q.n > 0 && isLate(q.oldest, now)
              return (
                <li key={q.href} className={`border-t last:border-b ${ruleCls}`}>
                  <Link href={q.href} className={`group grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 items-center py-4 hover:bg-neutral-100 dark:hover:bg-neutral-900 ${focusRing}`}>
                    <span className="font-semibold text-[17px] text-neutral-900 dark:text-white">
                      {q.title}{' '}
                      {q.n === 0 ? <Tag kind="ok">Vuota</Tag> : late ? <Tag kind="late">In ritardo</Tag> : <Tag kind="wait">In attesa</Tag>}
                    </span>
                    <span className={`text-sm ${mutedCls}`}>{q.n > 0 ? `${q.n} in attesa · ${q.what} ${ageLabel(q.oldest, now)}${q.extra}` : q.empty}</span>
                    <span className="col-start-2 row-start-1 row-span-2 min-h-11 flex items-center font-semibold text-neutral-900 dark:text-white group-hover:underline underline-offset-4">{q.n > 0 ? q.go : 'Apri'}</span>
                  </Link>
                </li>
              )
            })}
          </ul>
          <p className={`mt-2 ${hintCls}`}>«In ritardo»: il più vecchio aspetta da più di {LATE_HOURS} ore.</p>
        </section>

        <section aria-labelledby="h-contenuti">
          <SectionTitle id="h-contenuti">Contenuti</SectionTitle>
          <ul>
            {contents.map(c => (
              <li key={c.label} className={`flex flex-wrap items-center justify-between gap-4 py-3 border-t last:border-b ${ruleCls}`}>
                <span><b className="font-semibold text-neutral-900 dark:text-white">{c.label}</b> <span className={mutedCls}>{c.info}</span></span>
                <Link href={c.href} className={c.primary ? btn : btnLink}>{c.action}</Link>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </>
  )
}
