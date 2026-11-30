import { getLang } from '@/lib/lang'
import { tFor } from '@/lib/dict'
export const metadata = { title: 'Informativa sulla privacy — ASSUML' }

// Testo aggiornato secondo report_tecnico_normativo_privacy_assuml.md (28 nov 2026). Resta da far validare all'associazione/a un giurista.
// Riferimento normativo: nuova Legge federale sulla protezione dei dati (nLPD, in vigore dal 1° settembre 2023) e, in via prudenziale, GDPR.
// Da rivedere al go-live definitivo: sezione 5 (provider di hosting ed email), sezione 3 se la verifica delle ricevute diventa automatica (art. 21 nLPD), data qui sotto.

const H2 = 'font-black text-2xl tracking-tight text-neutral-900 dark:text-white mt-12'
const P  = 'mt-3 text-neutral-600 dark:text-neutral-300 leading-relaxed'
const LI = 'mt-2 text-neutral-600 dark:text-neutral-300 leading-relaxed'

export default async function PrivacyPage() {
  const lang = await getLang()
  const t = tFor(lang)
  return (
    <>
    <section lang="it" className="max-w-6xl mx-auto px-6 py-20">
      <h1>
        Informativa sulla privacy
      </h1>
      {lang === 'en' && <p lang="en" className="mt-4 text-base font-semibold">{t('legal.notice')}</p>}
      <p className="mt-4 text-sm font-mono text-neutral-600 dark:text-neutral-400">Ultimo aggiornamento: 1 dicembre 2026</p>
    </section>
    <div lang="it" className="max-w-3xl mx-auto px-6 py-12">
      <p className={P}>
        Questa pagina spiega quali dati personali tratta il sito di ASSUML, perché, con chi li condivide e quali sono i tuoi diritti.
        Si applica la Legge federale svizzera sulla protezione dei dati (nLPD) e, in via prudenziale per gli studenti residenti nell&apos;Unione europea, il GDPR.
      </p>

      <h2 className={H2}>1. Titolare del trattamento</h2>
      <p className={P}>
        ASSUML — Associazione Studenti Conservatorio della Svizzera Italiana, Via Soldino 9, 6900 Lugano (Ticino, Svizzera).
        Forma giuridica: associazione senza scopo di lucro ai sensi degli artt. 60 ss. del Codice civile svizzero (non iscritta al Registro di commercio).
        Contatto per la protezione dei dati:{' '}
        <a className="underline underline-offset-4" href="mailto:studenti@conservatorio.ch">studenti@conservatorio.ch</a>.
      </p>

      <h2 className={H2}>2. Quali dati raccogliamo</h2>
      <ul className="list-disc pl-6 mt-3">
        <li className={LI}><strong>Account.</strong> Accedi con il tuo account Google: riceviamo nome, indirizzo email e foto del profilo. L&apos;accesso è consentito solo con indirizzi @conservatorio.ch e @assuml.ch.</li>
        <li className={LI}><strong>Materiali caricati.</strong> File PDF, titolo, descrizione e prezzo che scegli di pubblicare, collegati al tuo account.</li>
        <li className={LI}><strong>Pagamenti tra studenti.</strong> Se vendi un materiale, le tue coordinate di pagamento (IBAN o numero Twint) non sono pubbliche: vengono mostrate esclusivamente agli utenti autenticati che avviano la procedura d&apos;acquisto del tuo materiale per completarla, cioè per poterti pagare. Se acquisti, carichi una ricevuta di pagamento (PDF o immagine) che viene esaminata dagli amministratori per sbloccare l&apos;accesso: ti invitiamo a oscurare eventuali dati non pertinenti prima del caricamento (ad esempio il saldo del conto o altre transazioni).</li>
        <li className={LI}><strong>Ordini dello shop.</strong> Se ordini un articolo dello shop di ASSUML registriamo articoli, quantità, importo, metodo di pagamento e stato dell&apos;ordine (pagamento e ritiro al Conservatorio). Se paghi con TWINT o bonifico carichi una ricevuta di pagamento (PDF o immagine) che viene esaminata dagli amministratori per confermare l&apos;ordine: ti invitiamo a oscurare eventuali dati non pertinenti prima del caricamento. Se paghi con carta (quando disponibile), i dati della carta sono gestiti direttamente da Stripe e non passano dai nostri sistemi.</li>
        <li className={LI}><strong>Donazioni</strong> (quando attive). Importo ed eventuali nome ed email indicati da te. I dati della carta sono gestiti direttamente da Stripe e non passano dai nostri sistemi.</li>
        <li className={LI}><strong>Dati tecnici.</strong> Indirizzo IP e informazioni di accesso, usati per sicurezza e per limitare gli abusi (ad esempio troppi tentativi di accesso o troppi invii).</li>
      </ul>

      <h2 className={H2}>3. Perché li trattiamo</h2>
      <ul className="list-disc pl-6 mt-3">
        <li className={LI}>Permetterti di accedere, caricare e consultare materiali, gestire gli acquisti tra studenti e gli ordini dello shop.</li>
        <li className={LI}>Verificare le ricevute e moderare i contenuti.</li>
        <li className={LI}>Ricevere e rendicontare le donazioni.</li>
        <li className={LI}>Proteggere il sito da abusi e garantirne il funzionamento.</li>
      </ul>
      <p className={P}>
        Il trattamento è necessario per l&apos;esecuzione del servizio da te richiesto (art. 31 cpv. 2 lett. a nLPD) e per il legittimo interesse di ASSUML
        a garantire la sicurezza e l&apos;integrità della piattaforma. Attualmente non utilizziamo processi decisionali automatizzati né profilazione:
        la verifica delle ricevute avviene manualmente.
      </p>

      <h2 className={H2}>4. Cookie e archiviazione locale</h2>
      <p className={P}>
        Usiamo solo cookie tecnici necessari: il cookie di sessione che ti mantiene collegato dopo il login e quelli di sicurezza dell&apos;accesso.
        Può essere salvata nel browser anche la preferenza per il tema chiaro o scuro. Non usiamo cookie di profilazione né strumenti di analisi del traffico.
      </p>

      <h2 className={H2}>5. Con chi condividiamo i dati</h2>
      <ul className="list-disc pl-6 mt-3">
        <li className={LI}><strong>Infrastruttura di hosting e database:</strong> attualmente ospitati su server privato dedicato in Svizzera (fase di anteprima); in produzione potranno essere migrati verso un fornitore cloud situato in Svizzera o nello Spazio economico europeo.</li>
        <li className={LI}><strong>Fornitore di posta elettronica:</strong> per l&apos;invio delle notifiche di servizio, quando attive (Google o Infomaniak, in fase di finalizzazione).</li>
        <li className={LI}><strong>Google</strong>, per l&apos;autenticazione tramite account istituzionale.</li>
        <li className={LI}><strong>Google Maps</strong>, solo se nella pagina di un evento scegli di mostrare la mappa: Google riceve il tuo indirizzo IP e può impostare cookie. Senza il tuo clic la mappa non viene caricata.</li>
        <li className={LI}><strong>Cloudflare</strong>, per l&apos;instradamento e la protezione del traffico di rete.</li>
        <li className={LI}><strong>Stripe</strong>, per l&apos;elaborazione dei pagamenti con carta delle donazioni e degli ordini dello shop (quando attivi).</li>
        <li className={LI}><strong>Gli altri utenti</strong>, limitatamente a titolo, descrizione e prezzo dei materiali pubblicati, e alle coordinate di pagamento del venditore, esclusivamente per gli utenti che avviano la procedura d&apos;acquisto per completarla.</li>
        <li className={LI}><strong>Gli amministratori di ASSUML</strong>, per la moderazione dei contenuti e la verifica delle ricevute.</li>
      </ul>
      <p className={P}>Non vendiamo i dati personali.</p>

      <h2 className={H2}>6. Trasferimenti all&apos;estero</h2>
      <p className={P}>
        I dati trattati da Google, Cloudflare e Stripe possono essere trasferiti e trattati negli Stati Uniti d&apos;America e nello Spazio economico europeo (SEE).
        Per gli Stati Uniti, il trasferimento avviene verso fornitori certificati ai sensi dello Swiss-U.S. Data Privacy Framework (riconosciuto dal Consiglio federale
        svizzero come adeguato) e/o sulla base delle Clausole contrattuali standard (SCC) approvate dall&apos;IFPDT. L&apos;infrastruttura principale del sito risiede in Svizzera.
      </p>

      <h2 className={H2}>7. Per quanto tempo conserviamo i dati</h2>
      <ul className="list-disc pl-6 mt-3">
        <li className={LI}><strong>Account e materiali pubblicati:</strong> conservati finché l&apos;account rimane attivo o fino alla richiesta di cancellazione da parte dell&apos;utente.</li>
        <li className={LI}><strong>Ricevute di pagamento (acquisti tra studenti e ordini dello shop):</strong> usate solo per la verifica da parte degli amministratori, conservate al massimo 30 giorni dal caricamento e poi cancellate automaticamente; una ricevuta ancora in attesa di verifica resta fino alla verifica (salvo contestazioni in corso).</li>
        <li className={LI}><strong>Dati tecnici e log di sicurezza:</strong> conservati per un massimo di 30 giorni (o fino a 90 giorni in caso di indagini su abusi o incidenti di sicurezza).</li>
        <li className={LI}><strong>Ordini dello shop:</strong> conservati secondo gli obblighi contabili previsti dal diritto svizzero (10 anni); la ricevuta di pagamento allegata segue invece la regola dei 30 giorni indicata sopra.</li>
        <li className={LI}><strong>Dati relativi alle donazioni:</strong> conservati secondo gli obblighi contabili previsti dal diritto svizzero (10 anni).</li>
        <li className={LI}><strong>Backup:</strong> cifrati e sovrascritti ciclicamente entro 30 giorni.</li>
      </ul>

      <h2 className={H2}>8. Sicurezza</h2>
      <p className={P}>
        La connessione è cifrata (HTTPS), l&apos;accesso agli strumenti di amministrazione è riservato e i backup sono cifrati.
        Nessun sistema è sicuro al cento per cento: ti invitiamo a non caricare dati che non vuoi condividere.
      </p>

      <h2 className={H2}>9. I tuoi diritti</h2>
      <p className={P}>
        Puoi chiedere di accedere ai tuoi dati, correggerli, cancellarli, limitarne il trattamento o riceverli in un formato leggibile, e opporti al trattamento.
        Scrivi a <a className="underline underline-offset-4" href="mailto:studenti@conservatorio.ch">studenti@conservatorio.ch</a>: rispondiamo entro 30 giorni.
        Puoi anche rivolgerti all&apos;Incaricato federale della protezione dei dati e della trasparenza (IFPDT).
      </p>

      <h2 className={H2}>10. Modifiche</h2>
      <p className={P}>
        Possiamo aggiornare questa informativa. La data in alto indica l&apos;ultima versione. Le condizioni d&apos;uso del servizio sono nella pagina{' '}
        <a className="underline underline-offset-4" href="/termini">Termini e condizioni</a>.
      </p>
    </div>
    </>
  )
}
