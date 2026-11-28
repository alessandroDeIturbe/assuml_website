export const metadata = { title: 'Contatti — ASSUML' }

export default function ContattiPage() {
  return (
    <div className="max-w-6xl mx-auto px-6">

      {/* Header */}
      <section className="py-20">
        <h1>
          Contatti
        </h1>
        <p className="mt-6 text-lg max-w-xl">
          Scrivici per collaborazioni, sponsor, press o per qualsiasi domanda sull'associazione.
        </p>
      </section>

      {/* Contatti e indirizzo in band-ink */}
      <section className="band-ink py-14 md:py-20">
        <div className="grid md:grid-cols-3 gap-10 mb-14">
          <div className="space-y-3">
            <h2 className="font-display uppercase font-extrabold text-sm" style={{ fontVariationSettings: "'wdth' 78" }}>Studenti</h2>
            <p className="text-sm text-white leading-relaxed">
              Per domande su upload di materiali, acquisti, account o problemi tecnici.
            </p>
            <a href="mailto:studenti@conservatorio.ch" className="block text-sm font-mono font-semibold text-white hover:underline transition">
              studenti@conservatorio.ch
            </a>
          </div>

          <div className="space-y-3">
            <h2 className="font-display uppercase font-extrabold text-sm" style={{ fontVariationSettings: "'wdth' 78" }}>Sponsor & Partner</h2>
            <p className="text-sm text-white leading-relaxed">
              Per proposte di sponsorizzazione, partnership istituzionali e collaborazioni con festival.
            </p>
            <a href="mailto:studenti@conservatorio.ch" className="block text-sm font-mono font-semibold text-white hover:underline transition">
              studenti@conservatorio.ch
            </a>
          </div>

          <div className="space-y-3">
            <h2 className="font-display uppercase font-extrabold text-sm" style={{ fontVariationSettings: "'wdth' 78" }}>Press & Media</h2>
            <p className="text-sm text-white leading-relaxed">
              Per richieste di interviste, materiale stampa e comunicati ufficiali.
            </p>
            <a href="mailto:studenti@conservatorio.ch" className="block text-sm font-mono font-semibold text-white hover:underline transition">
              studenti@conservatorio.ch
            </a>
          </div>
        </div>

        <div className="pt-10 border-t border-white/20">
          <h2 className="font-display uppercase font-extrabold text-sm mb-6" style={{ fontVariationSettings: "'wdth' 78" }}>Sede</h2>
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
