import Link from 'next/link'
import { getLang } from '@/lib/lang'
import { tFor } from '@/lib/dict'

export const metadata = { title: 'Grazie — ASSUML' }

// Ritorno da Stripe dopo una donazione. Non legge la sessione: l'esito vero lo registra il webhook e la ricevuta arriva da Stripe per email.
export default async function GraziePage() {
  const t = tFor(await getLang())
  return (
    <div className="max-w-6xl mx-auto px-6">
      <section className="py-20">
        <h1>{t('sostienici.thanksTitle')}</h1>
        <p className="mt-6 text-lg max-w-xl">{t('sostienici.thanksText')}</p>
      </section>
      <section className="py-16">
        <Link href="/" className="inline-flex min-h-11 items-center px-5 bg-neutral-900 text-white dark:bg-white dark:text-neutral-900 text-sm font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FF4D4D] focus-visible:outline-offset-2">{t('sostienici.thanksHome')}</Link>
      </section>
    </div>
  )
}
