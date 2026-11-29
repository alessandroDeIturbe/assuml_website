#!/bin/sh
# Compatibilità espandi/contrai CON DATI REALI: release VECCHIA (HEAD + fix Suspense + route /api/health) contro DB già migrato.
# Una nota approvata seminata nel DB deve comparire in /appunti servita dalla release vecchia (la pagina nasconde gli errori DB: lista vuota = KO).
# Release sotto SECURITY_EPOCH: usata solo con BG_ALLOW_BELOW_EPOCH=1 (test di compatibilità), mai in produzione.
set -eu
export TRUST_CF=0   # proxy dei test: nessun IP client fidato (obbligatorio esplicito)
. "$(dirname "$0")/lib.sh"; load_env "${1:-test}"
export BG_ENV=$ENVN; BG="$D/bg.sh"; ROOT="$D/.."; R="$DEPLOY_HOME/releases/$ENVN"; S="$D/state/$ENVN"; export PATH=/opt/homebrew/opt/node@22/bin:$PATH
PP=${BG_PROXY_PORT:-3310}
ok() { echo "OK  $1"; }; ko() { echo "KO  $1"; exit 1; }
page() { curl -s -m 10 "http://127.0.0.1:$PP/appunti"; }
RND=$(openssl rand -hex 3); TITLE="MIG-$RND"
dc exec -T db psql -v ON_ERROR_STOP=1 -q -U "$POSTGRES_USER" -d "${DB_NAME:-$POSTGRES_DB}" <<SQL
INSERT INTO "User"(id,email,name) VALUES ('mig$RND','mig$RND@t.local','Autore') ON CONFLICT DO NOTHING;
INSERT INTO "Note"(id,title,"fileKey","authorId",status,"updatedAt") VALUES ('mign$RND','$TITLE','k/mig$RND','mig$RND','APPROVED',now());
SQL
OLD=oldhead-$RND; mkdir -p "$R/$OLD"
git -C "$ROOT" archive HEAD | tar -x -C "$R/$OLD"
cp "$ROOT/src/app/accedi/page.jsx" "$R/$OLD/src/app/accedi/page.jsx"; cp "$ROOT/package-lock.json" "$R/$OLD/"
mkdir -p "$R/$OLD/src/app/api/health"; cp "$ROOT/src/app/api/health/route.js" "$R/$OLD/src/app/api/health/route.js"
[ ! -e "$R/$OLD/src/SECURITY_EPOCH" ] || ko "la release vecchia dovrebbe essere priva di src/SECURITY_EPOCH"   # epoch 0 per assenza
(cd "$R/$OLD" && npm ci --no-audit --no-fund >/dev/null 2>&1 && npx prisma generate >/dev/null 2>&1 && npm run build >/dev/null 2>&1) || ko "build release vecchia"
echo ok > "$R/$OLD/.build-ok"   # release costruita a mano: marcatore di build completa
grep -q fileEtag "$R/$OLD/prisma/schema.prisma" && ko "release vecchia contiene la nuova colonna"
NEW=$("$BG" build 2>/dev/null | tail -1)
BG_FORCE=1 "$BG" stop blue || true; BG_FORCE=1 "$BG" stop green || true
: > "$S/active"; : > "$S/previous"; : > "$S/previous.release"
"$BG" preview "$NEW" >/dev/null; "$BG" switch >/dev/null
EXPOSE_SLOT=1 "$BG" proxy >/dev/null 2>&1 & PX=$!; trap 'kill $PX 2>/dev/null; BG_FORCE=1 "$BG" stop blue; BG_FORCE=1 "$BG" stop green' EXIT; sleep 2
page | grep -q "$TITLE" && ok "release NUOVA su DB migrato: la nota seminata è servita" || ko "nuova non legge il DB"
"$BG" preview "$OLD" >/dev/null 2>&1 && ko "release sotto epoch accettata senza override" || ok "release vecchia rifiutata senza override (SECURITY_EPOCH)"
BG_ALLOW_BELOW_EPOCH=1 "$BG" preview "$OLD" >/dev/null && ok "release vecchia sana (health reale DB+storage) con override esplicito" || ko "vecchia non sana"
BG_ALLOW_BELOW_EPOCH=1 "$BG" switch >/dev/null; sleep 1
page | grep -q "$TITLE" && ok "rollback del codice: la release VECCHIA legge i dati dal DB migrato (Prisma vecchio, schema nuovo)" || ko "vecchia non legge il DB"
BG_ALLOW_BELOW_EPOCH=1 "$BG" rollback >/dev/null; sleep 1
page | grep -q "$TITLE" && ok "ritorno alla nuova release" || ko "ritorno KO"
echo "MIGRAZIONE/ROLLBACK: OK"
