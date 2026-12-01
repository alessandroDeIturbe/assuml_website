import { getLang } from '@/lib/lang'
import { tFor } from '@/lib/dict'

export const metadata = { title: 'Contatti — ASSUML' }

export default async function ContattiPage() {
  const lang = await getLang()
  const t = tFor(lang)
  return (
    <div className="max-w-6xl mx-auto px-6">

      {/* Header */}
      <section className="py-20">
        <h1>
          {t('contatti.title')}
        </h1>
        <p className="mt-6 text-lg max-w-xl">
          {t('contatti.intro')}
        </p>
      </section>

      {/* Contatti e indirizzo in band-ink */}
      <section className="band-ink py-14 md:py-20">
        <div className="grid md:grid-cols-3 gap-10 mb-14">
          <div className="space-y-3">
            <h2 className="font-display uppercase font-extrabold text-sm" style={{ fontVariationSettings: "'wdth' 78" }}>{t('contatti.studenti')}</h2>
            <p className="text-sm text-white leading-relaxed">
              {t('contatti.studentiText')}
            </p>
            <a href="mailto:studenti@conservatorio.ch" className="block text-sm font-mono font-semibold text-white hover:underline transition">
              studenti@conservatorio.ch
            </a>
          </div>

          <div className="space-y-3">
            <h2 className="font-display uppercase font-extrabold text-sm" style={{ fontVariationSettings: "'wdth' 78" }}>{t('contatti.sponsor')}</h2>
            <p className="text-sm text-white leading-relaxed">
              {t('contatti.sponsorText')}
            </p>
            <a href="mailto:studenti@conservatorio.ch" className="block text-sm font-mono font-semibold text-white hover:underline transition">
              studenti@conservatorio.ch
            </a>
          </div>

          <div className="space-y-3">
            <h2 className="font-display uppercase font-extrabold text-sm" style={{ fontVariationSettings: "'wdth' 78" }}>{t('contatti.press')}</h2>
            <p className="text-sm text-white leading-relaxed">
              {t('contatti.pressText')}
            </p>
            <a href="mailto:studenti@conservatorio.ch" className="block text-sm font-mono font-semibold text-white hover:underline transition">
              studenti@conservatorio.ch
            </a>
          </div>
        </div>

        <div className="pt-10 border-t border-white/20">
          <h2 className="font-display uppercase font-extrabold text-sm mb-6" style={{ fontVariationSettings: "'wdth' 78" }}>{t('contatti.sede')}</h2>
          <address className="not-italic text-sm text-white leading-relaxed font-mono">
            ASSUML — Associazione Studenti<br />
            Conservatorio della Svizzera Italiana<br />
            Via Soldino 9<br />
            6900 Lugano — Ticino, CH<br />
            <a href="mailto:studenti@conservatorio.ch" className="underline hover:text-white/80 transition mt-3 inline-block">
              studenti@conservatorio.ch
            </a>
          </address>
        </div>
      </section>

    </div>
  )
}
