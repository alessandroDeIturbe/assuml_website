import { getLang } from '@/lib/lang'
import { tFor } from '@/lib/dict'
export const metadata = { title: 'Termini e condizioni — ASSUML' }

// BOZZA richiesta da report_tecnico_normativo_privacy_assuml.md (ASSUML = solo intermediario tecnico/bacheca).
// Da far validare all'associazione/a un giurista prima della pubblicazione. Foro: Lugano (sede), valore predefinito da confermare.

const H2 = 'font-black text-2xl tracking-tight text-neutral-900 dark:text-white mt-12'
const P  = 'mt-3 text-neutral-600 dark:text-neutral-300 leading-relaxed'
const LI = 'mt-2 text-neutral-600 dark:text-neutral-300 leading-relaxed'

export default async function TerminiPage() {
  const lang = await getLang()
  const t = tFor(lang)
  return (
    <>
    <section lang="it" className="max-w-6xl mx-auto px-6 py-20"><h1>Termini e condizioni</h1>{lang === 'en' && <p lang="en" className="mt-4 text-base font-semibold">{t('legal.notice')}</p>}<p className="mt-4 text-sm font-mono text-neutral-600 dark:text-neutral-400">Ultimo aggiornamento: 28 novembre 2026</p></section>
    <div lang="it" className="max-w-3xl mx-auto px-6 py-12">
      <p className={P}>
        Usando il portale di ASSUML (Associazione Studenti Conservatorio della Svizzera Italiana) accetti queste condizioni.
        Come trattiamo i tuoi dati è spiegato nell&apos;<a className="underline underline-offset-4" href="/privacy">informativa sulla privacy</a>.
      </p>

      <h2 className={H2}>1. Il servizio</h2>
      <p className={P}>
        Il portale è una bacheca che permette agli studenti di pubblicare, trovare e scambiare appunti e dispense e di consultare le attività dell&apos;associazione.
        L&apos;accesso alle funzioni riservate è consentito solo con un account Google @conservatorio.ch o @assuml.ch.
      </p>

      <h2 className={H2}>2. Ruolo di ASSUML</h2>
      <p className={P}>
        ASSUML agisce esclusivamente come intermediario tecnico e bacheca. ASSUML non è parte del contratto di compravendita tra studenti,
        non vende i materiali, non ne garantisce qualità, completezza, correttezza o la disponibilità dei diritti, e non risponde della mancata
        consegna, del mancato pagamento o di altre controversie tra venditore e acquirente.
      </p>

      <h2 className={H2}>3. Pagamenti tra studenti</h2>
      <ul className="list-disc pl-6 mt-3">
        <li className={LI}>Il pagamento avviene direttamente tra acquirente e venditore (IBAN o Twint indicati dal venditore): ASSUML non incassa né gestisce questi importi.</li>
        <li className={LI}>L&apos;acquirente carica una ricevuta di pagamento; gli amministratori la esaminano per sbloccare l&apos;accesso al materiale. La verifica è un supporto tecnico e non costituisce garanzia sul pagamento.</li>
        <li className={LI}>Eventuali rimborsi o contestazioni si risolvono tra le parti. ASSUML può sospendere un acquisto o un account in caso di abuso.</li>
        <li className={LI}>Prima di caricare una ricevuta oscura i dati non pertinenti (saldo del conto, altre transazioni).</li>
      </ul>

      <h2 className={H2}>4. Contenuti che pubblichi</h2>
      <ul className="list-disc pl-6 mt-3">
        <li className={LI}>Pubblichi solo materiali di cui hai i diritti o l&apos;autorizzazione. Sei responsabile di ciò che carichi.</li>
        <li className={LI}>Concedi ad ASSUML il diritto limitato di ospitare, mostrare e conservare i materiali per gestire il servizio.</li>
        <li className={LI}>I contenuti sono moderati: ASSUML può rifiutare o rimuovere materiali che violano queste condizioni o la legge, senza obbligo di preavviso.</li>
        <li className={LI}>I materiali acquistati sono per uso personale: non ridistribuirli, non copiarli e non eludere le protezioni di visualizzazione.</li>
      </ul>

      <h2 className={H2}>5. Uso corretto</h2>
      <p className={P}>
        Non è consentito abusare del servizio: tentativi di accesso non autorizzato, raccolta automatica di dati (scraping), invio di contenuti illeciti
        o fuorvianti, uso di account altrui. ASSUML può limitare o chiudere gli account che violano queste regole.
      </p>

      <h2 className={H2}>6. Donazioni</h2>
      <p className={P}>
        Quando attive, le donazioni sono volontarie e gestite tramite Stripe. Salvo diversa disposizione di legge non sono rimborsabili.
      </p>

      <h2 className={H2}>7. Disponibilità e responsabilità</h2>
      <p className={P}>
        Il portale è offerto così com&apos;è, anche in fase di anteprima, e può essere interrotto o modificato. Nei limiti consentiti dalla legge,
        ASSUML non risponde di danni indiretti o di interruzioni del servizio.
      </p>

      <h2 className={H2}>8. Modifiche, diritto applicabile e foro</h2>
      <p className={P}>
        Possiamo aggiornare queste condizioni; la data in alto indica l&apos;ultima versione. Si applica il diritto svizzero.
        Foro competente: Lugano, sede di ASSUML, salvi i fori inderogabili previsti dalla legge.
      </p>
      <p className={P}>
        Domande: <a className="underline underline-offset-4" href="mailto:studenti@conservatorio.ch">studenti@conservatorio.ch</a>.
      </p>
    </div>
    </>
  )
}
