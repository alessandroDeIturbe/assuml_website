export const metadata = { title: 'Informativa sulla privacy — ASSUML' }

// BOZZA da far rivedere all'associazione prima della pubblicazione: i punti [DA COMPILARE] non sono noti al sito.
// Riferimento normativo scelto: nuova Legge federale sulla protezione dei dati (nLPD, in vigore dal 1° settembre 2023).

const H2 = 'font-black text-2xl tracking-tight text-neutral-900 dark:text-white mt-12'
const P  = 'mt-3 text-neutral-600 dark:text-neutral-300 leading-relaxed'
const LI = 'mt-2 text-neutral-600 dark:text-neutral-300 leading-relaxed'

export default function PrivacyPage() {
  return (
    <div className="max-w-3xl mx-auto px-6 py-20">
      <h1 className="font-black text-5xl tracking-tight text-neutral-900 dark:text-white leading-none">
        Informativa sulla privacy
      </h1>
      <p className="mt-4 text-sm font-mono text-neutral-400">Ultimo aggiornamento: 28 novembre 2026</p>
      <p className={P}>
        Questa pagina spiega quali dati personali tratta il sito di ASSUML, perché, con chi li condivide e quali sono i tuoi diritti.
      </p>

      <h2 className={H2}>1. Titolare del trattamento</h2>
      <p className={P}>
        ASSUML — Associazione Studenti Conservatorio della Svizzera Italiana, Via Soldino 9, 6900 Lugano (Ticino, Svizzera).
        Forma giuridica e numero di registro: [DA COMPILARE]. Contatto per la protezione dei dati:{' '}
        <a className="underline underline-offset-4" href="mailto:studenti@assuml.ch">studenti@assuml.ch</a>.
      </p>

      <h2 className={H2}>2. Quali dati raccogliamo</h2>
      <ul className="list-disc pl-6 mt-3">
        <li className={LI}><strong>Account.</strong> Accedi con il tuo account Google: riceviamo nome, indirizzo email e foto del profilo. L&apos;accesso è consentito solo con indirizzi @conservatorio.ch e @assuml.ch.</li>
        <li className={LI}><strong>Materiali caricati.</strong> File PDF, titolo, descrizione e prezzo che scegli di pubblicare, collegati al tuo account.</li>
        <li className={LI}><strong>Pagamenti tra studenti.</strong> Se vendi un materiale, le tue coordinate di pagamento (IBAN o Twint) sono mostrate agli acquirenti. Se acquisti, carichi una ricevuta di pagamento (PDF o immagine) che può contenere nome e coordinate bancarie e che viene vista dagli amministratori per sbloccare l&apos;accesso.</li>
        <li className={LI}><strong>Donazioni</strong> (quando attive). Importo ed eventuali nome ed email indicati da te. I dati della carta sono gestiti direttamente da Stripe e non passano dai nostri sistemi.</li>
        <li className={LI}><strong>Dati tecnici.</strong> Indirizzo IP e informazioni di accesso, usati per sicurezza e per limitare gli abusi (ad esempio troppi tentativi di accesso o troppi invii).</li>
      </ul>

      <h2 className={H2}>3. Perché li trattiamo</h2>
      <ul className="list-disc pl-6 mt-3">
        <li className={LI}>Permetterti di accedere, caricare e consultare materiali e gestire gli acquisti tra studenti.</li>
        <li className={LI}>Verificare le ricevute e moderare i contenuti.</li>
        <li className={LI}>Ricevere e rendicontare le donazioni.</li>
        <li className={LI}>Proteggere il sito da abusi e garantirne il funzionamento.</li>
      </ul>

      <h2 className={H2}>4. Cookie e archiviazione locale</h2>
      <p className={P}>
        Usiamo solo cookie tecnici necessari: il cookie di sessione che ti mantiene collegato dopo il login e quelli di sicurezza dell&apos;accesso.
        Può essere salvata nel browser anche la preferenza per il tema chiaro o scuro. Non usiamo cookie di profilazione né strumenti di analisi del traffico.
      </p>

      <h2 className={H2}>5. Con chi condividiamo i dati</h2>
      <ul className="list-disc pl-6 mt-3">
        <li className={LI}><strong>Google</strong>, per l&apos;autenticazione.</li>
        <li className={LI}><strong>Cloudflare</strong>, che trasmette il traffico verso il sito e ne protegge la raggiungibilità.</li>
        <li className={LI}><strong>Stripe</strong>, per le donazioni con carta (quando attive).</li>
        <li className={LI}><strong>Gli altri utenti</strong>, limitatamente a titolo, descrizione, prezzo e coordinate di pagamento del venditore.</li>
        <li className={LI}><strong>Gli amministratori di ASSUML</strong>, per moderazione e verifica delle ricevute.</li>
      </ul>
      <p className={P}>Non vendiamo i dati personali.</p>

      <h2 className={H2}>6. Trasferimenti all&apos;estero</h2>
      <p className={P}>
        Google, Cloudflare e Stripe possono trattare dati anche fuori dalla Svizzera. Dove richiesto, il trasferimento avviene con garanzie adeguate
        (ad esempio clausole contrattuali standard). Dettagli e fornitori definitivi: [DA COMPILARE].
      </p>

      <h2 className={H2}>7. Per quanto tempo conserviamo i dati</h2>
      <p className={P}>
        Account, materiali e ricevute sono conservati finché l&apos;account è attivo o per il tempo necessario a gestire acquisti e contestazioni.
        Periodi esatti di conservazione: [DA COMPILARE]. I backup sono cifrati e conservati per un tempo limitato.
      </p>

      <h2 className={H2}>8. Sicurezza</h2>
      <p className={P}>
        La connessione è cifrata (HTTPS), l&apos;accesso agli strumenti di amministrazione è riservato e i backup sono cifrati.
        Nessun sistema è sicuro al cento per cento: ti invitiamo a non caricare dati che non vuoi condividere.
      </p>

      <h2 className={H2}>9. I tuoi diritti</h2>
      <p className={P}>
        Puoi chiedere di accedere ai tuoi dati, correggerli, cancellarli, limitarne il trattamento o riceverli in un formato leggibile, e opporti al trattamento.
        Scrivi a <a className="underline underline-offset-4" href="mailto:studenti@assuml.ch">studenti@assuml.ch</a>: rispondiamo entro 30 giorni.
        Puoi anche rivolgerti all&apos;Incaricato federale della protezione dei dati e della trasparenza (IFPDT).
      </p>

      <h2 className={H2}>10. Modifiche</h2>
      <p className={P}>
        Possiamo aggiornare questa informativa. La data in alto indica l&apos;ultima versione.
      </p>
    </div>
  )
}
