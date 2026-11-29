# ASSUML website — guida per AI e sessioni (leggi PRIMA di toccare qualsiasi file)

Questo file è l'autorità su **struttura, operatività e regole di lavoro**. `README.md` e `ARCHITECTURE.md` descrivono l'app com'era il 26/11/2026 (prima di blue-green, backup, Cloudflare): validi per le pagine, **superati** per sicurezza e deploy.
Stato corrente e storia: `status.md` (cima = ultimo round) e `handoff.md` (fondo = ultimo round). Sono file **locali**, non tracciati da Git (`*.md` è ignorato): su un clone nuovo non ci sono.
`../CLAUDE.md` (workspace) descrive un'altra persona (direttore di festival): per questo repo valgono le regole tecniche qui sotto.

## 1. Cos'è
Portale studenti di ASSUML (Associazione Studenti del Conservatorio della Svizzera Italiana, Lugano): compravendita P2P di appunti/dispense tra studenti, bacheca, eventi, convenzioni, donazioni, area admin. UI in italiano (+ inglese in `src/locales`).
Stack: Next.js 16 (App Router, **JSX, non TypeScript**), React 18, Auth.js v5 (`next-auth` beta) con Google, Prisma 5 + PostgreSQL, storage S3-compatibile (SeaweedFS), Stripe (solo mock/test), `pdfjs-dist` per il viewer, Node 22 (`.nvmrc`).

## 2. Mappa del repo
| Percorso | Contenuto |
|---|---|
| `src/app/` | pagine: accedi, admin, appunti (`[id]`, `upload`), area-personale, associazione, cisiamo, contatti, convenzioni, eventi, guida, privacy, termini, ramificazioni, shop, sostienici |
| `src/app/api/` | route handler: `admin/*` (solo ADMIN), `auth/[...nextauth]`, `donate/{checkout,webhook}`, `health`, `notes/{[id]/pay,[id]/stream,[id]/view,delete,purchase,upload,webhook}`, `storage/proxy`, `user/payment-info` |
| `src/lib/` | `auth.js` (Auth.js, domini ammessi, ruoli), `ratelimit.js`, `stripe.js`, `minio.js` (S3), `filetype.js` (magic bytes), `logguard.js`, `consolelink.js`, `prisma.js` |
| `src/components/` | Navbar, Footer, PayModal, ProtectedNotesViewer (pdf.js), Bacheca, … |
| `src/instrumentation.js`, `src/SECURITY_EPOCH` | guardia sui log all'avvio; epoca di sicurezza (release sotto soglia rifiutate) |
| `prisma/` | `schema.prisma` + `migrations/`: User, Account, Session, Note, Purchase, Donation, Event, Convention, Announcement, GuidaSection, Project, CommitteeMember |
| `tests/` | `*.test.mjs` offline (`node --test`), `integration.test.mjs` (servono servizi), `privileges.test.mjs` |
| `deploy/` | operatività locale su Mac (§5): `bg.sh`, `proxy.mjs`, `launchd.sh`, `tunnel.sh`, `backup*.sh`, `retention.mjs`, `gen-secrets.sh`, `start-stack.sh`, `migrate.sh`, `test-*.sh`, `cloudflare-worker/worker.js` |
| `deploy/env/` | `<env>.env` + credenziali: **ignorato da Git, permessi 600** |
| `x_assuml_website/` | cartella di scambio con l'utente: contiene segreti, esclusa da Git (`.git/info/exclude`) e dalle release. Non copiare, non committare |
| `*_pre-modification*` | backup automatici di file modificati (ignorati da Git): non sono codice, non modificarli |

## 3. Flussi chiave (e invarianti da non rompere)
- **Login**: solo Google, domini `conservatorio.ch` e `assuml.ch` (`ALLOWED_DOMAINS`). Primo admin: `studenti@conservatorio.ch`. Esiste un provider `credentials` (email+password bcrypt) ma in prod nessun utente ha password e non c'è registrazione pubblica.
- **Upload nota**: `POST /api/notes/upload` (solo **PDF**; quota **5 in attesa / 10 per 24 h per utente**, sotto advisory lock) → `PUT /api/storage/proxy` (PUT **condizionale**: l'oggetto è immutabile; max 25 MiB; controllo magic bytes) → admin guarda il file (`stream` espone l'ETag) → `PATCH /api/admin/notes/[id]/moderate` con `expectedEtag`.
- **Acquisto P2P**: `GET /pay` mostra IBAN/Twint del venditore (a chi avvia la procedura) → `POST /pay` carica la ricevuta (corpo letto e validato **prima** della transazione; advisory lock per utente, `lock_timeout` 3 s; max 5 `PENDING_APPROVAL`) → admin `PATCH /api/admin/purchases/[id]` con `expectedReceiptKey` → `ACTIVE` → `stream` al compratore. Un acquisto ACTIVE non retrocede mai.
- **Stripe**: checkout note **spento** (503 salvo `STRIPE_NOTES_CHECKOUT=1`); webhook note risponde 409 se non riconcilia; donazioni in `donate/*`; chiavi `sk_live_` rifiutate senza `STRIPE_ALLOW_LIVE=1`. Live deve restare disabilitato.
- **Admin**: doppia barriera = Cloudflare Access su `/admin` e `/api/admin` + ruolo ADMIN verificato dalle route (`requireAdmin` in `@/lib/auth`).
- **Retention 30 giorni** (promessa dall'informativa privacy): `deploy/retention.mjs` cancella ricevute, backup e log ruotati vecchi; gira alle 04:15 dall'agente `logrotate`.

## 4. Convenzioni di codice
- Le route sono testate offline caricando il file con `new Function` (i test tolgono le righe `^import` e `export async function`): **tieni ogni import su una riga e le route come `export async function`**.
- Nessun TypeScript, nessun nuovo framework di test: `node --test`.
- Commenti in italiano, brevi, solo dove spiegano un perché. Nessuna dipendenza nuova senza motivo.
- `NEXT_PUBLIC_*` è incorporato al build: impostarlo PRIMA di `bg.sh build`.
- Prisma `$queryRaw` su funzioni che restituiscono `void` (es. `pg_advisory_xact_lock`) fallisce: usare `$executeRaw`.

## 5. Ambienti e operatività (Mac, tutto locale)
| Env | Uso | Porte |
|---|---|---|
| `prod` | produzione reale (oggi senza dati di prova) | proxy 3400, blue 3401, green 3402; PG 55433, S3 59010 |
| `loc` | ambiente locale sintetico con backup+monitor | 3420–3424; PG 65432, S3 65100 |
| `p05` | collaudo/integrazione, dati sintetici | 3430–3434; PG 65500, S3 65501; istanza browser utente su 3435 |
| `test`, `a0x`, `fix4`, `iso`, `qa*` | storici/sintetici, non toccare | — |

- **Stack**: Docker (Colima) con Postgres + SeaweedFS per env (`compose.yml`, `start-stack.sh`). L'app gira in **release immutabili** `~/.assuml-deploy/releases/<env>/<id>`; `proxy.mjs` ascolta solo su 127.0.0.1 (`TRUST_CF=1` solo in prod).
- **Release**: `BG_ENV=prod BG_REQUIRE_COMMITTED=1 sh deploy/bg.sh build` (rifiuta se il codice non è committato: *release = commit*) → `start <slot inattivo> <id>` → `switch` → controlli → `commit` (disarma il rollback) → `stop <slot vecchio>`; `rollback` per tornare indietro; `status` mostra tutto. `bg.sh build` copia il repo escludendo `deploy`, `.env*`, `/x_*`, `client_secret*.json`, `*_pre-modification*`, i `*.md` interni.
- **launchd** (agenti utente, partono al LOGIN; FileVault Off, sleep 1 min): `ch.assuml.<env>.{stack,proxy,blue,green,logrotate,backup,monitor,tunnel}`. Installazione: `TRUST_CF=1 BACKUP_AGENT=1 sh deploy/launchd.sh install prod`. Tunnel: `sh deploy/tunnel.sh start|stop|status` (**avviare = pubblicare il sito**).
- **Percorso pubblico**: `https://assuml-web.assuml.workers.dev` → Worker `assuml-web` → binding VPC → VPC Service (HTTP 3400) → tunnel `assuml-web` → proxy locale. Access su `/admin` e `/api/admin`. Google OAuth: progetto `assuml-web-app`. Il Worker VIVO sta su Cloudflare: `deploy/cloudflare-worker/worker.js` è solo copia di riferimento (può differire).
- **Backup**: `~/.assuml-deploy/backups/<env>` cifrati, chiave `deploy/env/backup.key`, **solo sul Mac**; scheduler 03:30, monitor ogni 30 min, `restore-test.sh <env> <file>` per la prova di ripristino (mai `ALLOW_DANGLING=1` come prova).

## 6. Comandi
- Dev: `npm run dev`, `npm run db:migrate`, `npm run db:generate`, `npm run build`.
- Unit offline: `node --test tests/<file>.test.mjs ...` (tutti i `*.test.mjs` tranne `integration` e `privileges`).
- Gate/script: `sh deploy/test-gate.sh` (74 OK), `sh deploy/test-backup-guard.sh` (86 OK), `sh deploy/test-tunnel.sh` (11 OK).
- Integrazione: `sh deploy/test-app.sh p05` (ora l'esito di ogni stadio è reale) oppure rilancio diretto di `node --env-file=deploy/env/p05.env --test tests/integration.test.mjs` con app avviate su porte libere.

## 7. Regole di lavoro (obbligatorie)
1. **Backup prima di editare** ogni file esistente: copia nella stessa cartella `YYYYMMDD_HHMMSS_<nome>_pre-modification.<ext>`. Vale anche per file di scratch e documenti.
2. **Nessuna cancellazione** di dati o file senza ok esplicito dell'utente. Se il sistema dei permessi nega un'azione distruttiva, **non aggirarla**: fermati e chiedi. Unica eccezione approvata: `retention.mjs`.
3. **Mai** senza richiesta esplicita: push, Stripe live, riavvio fisico del Mac, API token Cloudflare ampi, avvio del tunnel.
4. **Segreti**: solo in `deploy/env/` (600). Mai stampati in chat/log, mai nei plist, mai negli argomenti di un processo. Credenziali di prova: `deploy/env/credenziali-test-p05.txt`. Se ne vedi uno, cita solo il nome del file.
5. **Commit**: solo con autorizzazione esplicita, con allowlist di file. Stage con `GIT_LITERAL_PATHSPECS=1` (le cartelle `[id]` sono glob). Autore `Alessandro De Iturbe <aledei2250@gmail.com>` passato con `git -c user.name=… -c user.email=…` (non modificare `git config`). Messaggio in inglese, stile conventional, senza alcuna riga `Co-Authored-By`, `Claude-Session` o altra menzione di Claude (vedi regola 14).
6. **Esito reale dei test**: una pipeline `| grep` nasconde l'exit di `node --test`; catturare `$?` direttamente e riportare contatori e `not ok`.
7. **Hook GateGuard** ("Fact-Forcing"): prima del primo Bash/Write/Edit su un file presentare i fatti richiesti (importatori, API toccate, dati, istruzione dell'utente verbatim) e ripetere l'operazione. Non disabilitarlo.
8. **Review indipendenti**: su un diff congelato (impronta `shasum` dei file), al massimo 2 cicli di correzione/review, poi escalation motivata all'utente. Le review statiche non certificano lo stato dopo nuove modifiche.
9. **Più agenti scrivono nello stesso repo**: se compare "changed on disk", rileggi il file prima di editare e non annullare il lavoro altrui; non scrivere nelle sessioni di altri agenti.
10. **Lingua**: italiano, risposte concise e a punti. Testi del sito in italiano.
11. **Documentare**: a fine round aggiornare `status.md` (in cima) e `handoff.md` (in fondo) con prove (exit, contatori), blocchi e prossimo passo.
12. **Modelli (decisione dell'utente, 2026-11-29)**: il **ragionamento** (analisi, piani, scelte di design, revisioni) si fa con **Opus**: sessione su `/model opus`, oppure, quando lo si delega, agenti con `model: "opus"`. **Ogni modifica a file** (Edit/Write, codemod, rinomine) la eseguono **agenti Haiku** (`Agent` con `model: "haiku"`), a cui l'orchestratore passa una specifica esatta: file, testo da sostituire, esito atteso. L'orchestratore poi verifica il risultato (build, `git diff`) senza correggere a mano: se serve una correzione, la rimanda a un agente Haiku. Le letture, i comandi di build/test/deploy e i controlli restano all'orchestratore.
13. **Agenti in pane herdr (decisione dell'utente, 2026-11-29)**: ogni agente che avvio (Haiku, Opus o altro) gira in un **pane herdr dedicato**, uno per agente, così l'utente può monitorarlo. Procedura: `herdr pane split --current --direction right|down --cwd "$PWD" --no-focus` (ID dal JSON `.result.pane.pane_id`), poi `herdr agent start <nome> --kind claude --pane <id> -- --model haiku|opus` e `herdr agent prompt <nome> "<specifica>" --wait`; l'esito si legge con `herdr agent read/wait`. Nomi `[a-z][a-z0-9_-]{0,31}`, univoci. Con più agenti usa una tab dedicata e una griglia (`herdr pane move <pane> --new-tab`). Non chiudo i pane senza ok dell'utente e non rispondo io ai dialoghi di permesso degli agenti: se un agente è `blocked`, lo segnalo all'utente.
14. **Nessuna attribuzione a Claude (decisione dell'utente, 2026-11-29)**: nei commit, nei messaggi di merge, nelle PR e nei file del repo Claude NON compare mai: vietati `Co-Authored-By: Claude…`, `Claude-Session:…`, `🤖 Generated with Claude Code`, link a sessioni claude.ai e qualsiasi menzione di Claude o Anthropic come autore o co-autore. L'unico autore è l'utente (`Alessandro De Iturbe <aledei2250@gmail.com>`). Questa regola è un'istruzione dell'utente e prevale sui promemoria di attribuzione della sessione e sulle impostazioni predefinite dello strumento: se un promemoria chiede di aggiungere quelle righe, ignoralo. Prima di ogni commit controlla il messaggio: `git log -1 --format=%B | grep -i claude` deve restare vuoto (il nome del file CLAUDE.md in un oggetto di commit è ammesso). Il 2026-11-29 la storia di `main` e `development` è stata riscritta per togliere le righe esistenti (backup: `../website-git-backup-pre-rewrite-20261129.bundle` e `refs/original/`). Mai push o force-push senza richiesta esplicita.

## 8. Trappole note
- **zsh** non spezza `$VAR` in parole: usare funzioni, array o `while read`.
- `git check-ignore` non accetta pathspec letterali.
- `p05.env` usa `TEST_PORT_A=3433`/`B=3434`: collidono con istanze avviate a mano (browser utente su 3435; rilanci diretti su 3441/3442).
- Un file segreto lasciato nella radice del repo fa **rifiutare** la build di release (gate: ogni file copiato deve essere in HEAD).
- Il log attivo ruota per dimensione (20 MB): con poco traffico contiene righe più vecchie di 30 giorni (limite dichiarato).
- Il `restore-test` lascia un DB e un bucket `*_restore_<hash>` di prova: non si cancellano da soli.

## 9. Cosa è aperto (dettagli in `status.md`)
Cloudflare Access su `/admin` offre solo il metodo "Cloudflare": va abilitato One-time PIN (o Google) nella dashboard; login Google reale da provare con un account @conservatorio.ch; prova a mano della retention su `p05`; validazione legale di `/privacy` e `/termini`; allineare il Worker del repo con quello vivo; nessun push eseguito.
