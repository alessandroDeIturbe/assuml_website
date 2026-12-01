# ASSUML — Portale Studenti

Portale web di ASSUML, l'Associazione Studenti del Conservatorio della Svizzera Italiana (Lugano): compravendita di appunti tra studenti, bacheca, eventi, convenzioni, progetti (CiSiamo, Ramificazioni…), shop, donazioni e area admin. Interfaccia in italiano, con versione inglese.

Aggiornato al 30 novembre 2026. Le regole di lavoro e l'operatività completa stanno in `CLAUDE.md`; `ARCHITECTURE.md` descrive l'app al 26 novembre 2026 ed è superato per sicurezza e deploy.

---

## Stack

| Livello | Tecnologia |
|---|---|
| App | Next.js 16 (App Router, JSX, niente TypeScript), React 18 nel `package.json` (il runtime di `app/` è il React 19 incluso in Next), Tailwind CSS 3 |
| Auth | Auth.js v5 (`next-auth` beta): Google, solo domini `conservatorio.ch` e `assuml.ch`; ruoli `STUDENT` / `ADMIN` |
| Dati | Prisma 5 + PostgreSQL |
| Storage | S3-compatibile: SeaweedFS (default) oppure MinIO per ambiente (`STORAGE=minio`) |
| Pagamenti | Stripe Checkout per donazioni e ordini dello shop (solo chiavi test; live disabilitato); TWINT/IBAN con ricevuta confermata da un admin |
| Viewer PDF | `pdfjs-dist` su canvas, stream autenticato e filigrana |
| Admin | editor foto Filerobot (MIT), riordino per trascinamento con dnd-kit |
| Runtime | Node 22 (`.nvmrc`) |

---

## Funzionalità

- **Appunti tra studenti**: upload solo PDF (quota 5 in attesa / 10 al giorno per utente, max 25 MiB, controllo dei magic bytes, oggetto immutabile); moderazione admin; acquisto P2P con IBAN/TWINT del venditore e ricevuta sbloccata da un admin; lettura nel viewer protetto (`/api/notes/[id]/stream`, l'URL dello storage non arriva mai al browser).
- **Shop**: catalogo da DB, varianti e pezzi disponibili, carrello nel browser, cassa con login; pagamento con Stripe oppure TWINT/bonifico con ricevuta; solo ritiro al Conservatorio. Prezzi e disponibilità ricalcolati sempre dal server. Coda admin `/admin/ordini`.
- **Sostienici**: donazioni Stripe e quote sostenitore con pop-up esplicativo, entrambe modificabili da `/admin/sostienici`.
- **Contenuti**: bacheca, eventi (programma, prossimo appuntamento, archivio, legame con i progetti), convenzioni (indirizzo su Google Maps, ordinabili), comitato, guida dello studente, statuto, progetti con pagina propria e menu "Progetti" generato dal DB.
- **Admin** (`/admin`): code Appunti, Ricevute e Ordini con anteprima, pannelli per ogni contenuto con foto (editor integrato) e riordino per trascinamento, impostazioni shop, browser dello storage. Doppia barriera: Cloudflare Access su `/admin` e `/api/admin`, più il ruolo ADMIN verificato da ogni rotta.
- **Lingue**: italiano e inglese (cookie `lang`, dizionari in `src/locales`, campi `*_en` nel DB). Privacy e termini solo in italiano.
- **Privacy**: ricevute, backup e log ruotati cancellati dopo 30 giorni da `deploy/retention.mjs`.

---

## Mappa del repo

| Percorso | Contenuto |
|---|---|
| `src/app/` | pagine pubbliche (accedi, appunti, area-personale, associazione, cisiamo, contatti, convenzioni, eventi, guida, privacy, progetti, ramificazioni, shop, sostienici, termini) e `admin/` |
| `src/app/api/` | rotte: `admin/*`, `auth`, `donate/{checkout,webhook}` (anche gli ordini shop pagati con carta), `health`, `img`, `notes/*`, `shop/orders/*`, `storage/proxy`, `user/payment-info` |
| `src/lib/` | auth, Prisma, storage S3, Stripe, rate limit, tipi file, logica pura (shop, riordino, collezioni, progetti) testata offline |
| `src/components/` | Navbar, Footer, viewer PDF, pagina progetto, `admin/` (code, pannelli, `ImageEditor`, `SortableList`), `shop/` (carrello, cassa, ricevute) |
| `prisma/` | `schema.prisma` e migrazioni (solo additive) |
| `tests/` | test offline `*.test.mjs` (`node --test`); `integration` e `privileges` richiedono i servizi |
| `deploy/` | operatività locale su Mac: release blue-green, proxy, launchd, tunnel Cloudflare, backup cifrati, retention, migrazioni |
| `deploy/env/` | variabili e credenziali per ambiente: ignorato da Git, permessi 600 |

---

## Sviluppo locale

```bash
nvm use                 # Node 22
npm ci
cp .env.example .env    # compilare i valori (vedi sotto)
npm run db:migrate      # migrazioni Prisma
npm run dev             # http://localhost:3000
```

Variabili (nomi in `.env.example`): `DATABASE_URL`, `NEXTAUTH_URL`, `NEXTAUTH_SECRET`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `MINIO_ENDPOINT`, `MINIO_ACCESS_KEY`, `MINIO_SECRET_KEY`, `MINIO_BUCKET`, `STRIPE_SECRET_KEY` (solo `sk_test_`), `STRIPE_WEBHOOK_SECRET`, `STRIPE_NOTE_WEBHOOK_SECRET`, `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`, `NEXT_PUBLIC_BASE_URL`. Le variabili `NEXT_PUBLIC_*` sono incorporate al build. Nessun segreto va committato.

Webhook Stripe in locale (Stripe CLI, chiave test):

```bash
stripe listen --events checkout.session.completed,checkout.session.async_payment_succeeded,checkout.session.async_payment_failed,checkout.session.expired --forward-to http://127.0.0.1:<porta>/api/donate/webhook
```

## Test

```bash
node --test tests/<file>.test.mjs        # offline, un file alla volta (esclusi integration e privileges)
sh deploy/test-gate.sh                    # gate di release
sh deploy/test-app.sh p05                 # integrazione su un ambiente di collaudo
```

---

## Ambienti e rilascio (Mac, tutto locale)

- Ogni ambiente (`prod`, `p05` collaudo, `loc`…) ha il proprio stack Docker (Postgres + storage) e il proprio file in `deploy/env/`.
- L'app gira in release immutabili `~/.assuml-deploy/releases/<env>/<id>` con due slot (blue/green) dietro `deploy/proxy.mjs` in ascolto su 127.0.0.1.
- Rilascio: `BG_ENV=<env> BG_REQUIRE_COMMITTED=1 sh deploy/bg.sh build` (release = commit) → `start` sullo slot libero → `switch` → controlli → `commit`; `rollback` per tornare indietro, `status` per lo stato.
- Migrazioni: `sh deploy/migrate.sh <env>`, sempre dopo un backup (`sh deploy/backup.sh <env>`, cifrato, fail-closed).
- Pubblicazione: Worker Cloudflare → tunnel → proxy locale (`sh deploy/tunnel.sh start|stop|status`; avviare il tunnel significa pubblicare il sito).
- Servizi persistenti: agenti launchd `ch.assuml.<env>.*` (`sh deploy/launchd.sh install <env>`).

Dettagli, porte, trappole note e punti aperti: `CLAUDE.md`.

---

## Design

Griglia svizzera (Archivo per i titoli, Work Sans per il testo) con materiali mixed media (mezzitoni, grana, sovrastampa, pentagramma, annotazioni a mano); palette dei 9 toni del gradiente del logo (`src/lib/spectrum.js`); tema chiaro e scuro. Sistema completo in `DESIGN.md` (file locale).
