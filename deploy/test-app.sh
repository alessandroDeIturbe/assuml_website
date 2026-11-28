#!/bin/sh
# Copia pulita (npm ci) in directory NUOVA, migrazioni con admin, app con credenziali APPLICATIVE, test unit+privilegi+integrazione su stack <env>.
# Uso: deploy/test-app.sh [env] (default test). Porte da TEST_PORT_A/B dell'env. Nessuna cancellazione: la directory di lavoro resta (percorso stampato).
set -eu
. "$(dirname "$0")/lib.sh"; load_env "${1:-test}"
ROOT="$D/.."; W="$DEPLOY_HOME/work/testapp-$ENVN-$(date +%Y%m%d_%H%M%S)-$$"; mkdir -p "$W"; export PATH=/opt/homebrew/opt/node@22/bin:$PATH
A=; B=; trap 'kill $A $B 2>/dev/null; echo "directory di test conservata: $W"' EXIT
case "$STRIPE_SECRET_KEY" in sk_live_*) die "env $ENVN contiene sk_live_";; esac
rsync -a --exclude node_modules --exclude .next --exclude .git --exclude 'deploy/env' --exclude 'deploy/backups' --exclude 'deploy/state' --exclude '*_pre-modification*' "$ROOT/" "$W/"
cd "$W"; npm ci --no-audit --no-fund >/dev/null 2>&1; npx prisma generate >/dev/null 2>&1
"$D/migrate.sh" "$ENVN" "$W"; node --env-file="$D/env/$ENVN.env" "$D/init-bucket.mjs" >/dev/null
export DATABASE_URL="$APP_DB_URL" MINIO_ENDPOINT="http://127.0.0.1:$MINIO_PORT" MINIO_ACCESS_KEY="${S3_APP_KEY:-$MINIO_ROOT_USER}" MINIO_SECRET_KEY="${S3_APP_SECRET:-$MINIO_ROOT_PASSWORD}" ROLE_REFRESH_SECONDS=1
PA=${TEST_PORT_A:-3203}; PB=${TEST_PORT_B:-3204}
F=0   # esito REALE di ogni stadio (le pipeline con grep nascondono l'exit di node --test)
node --test tests/stripe.test.mjs tests/ratelimit.test.mjs tests/proxy.test.mjs tests/seal.test.mjs tests/logguard.test.mjs tests/consolelink.test.mjs tests/webhook-reconcile.test.mjs tests/upload-formats.test.mjs tests/upload-quota.test.mjs tests/pay-quota.test.mjs tests/pay-concurrency.test.mjs tests/retention.test.mjs tests/publication-races.test.mjs tests/p2p-receipts.test.mjs tests/moderation-popup.test.mjs tests/upload-ui-limit.test.mjs > "$W/unit.out" 2>&1 || F=1; grep -E '^(# |ℹ )(pass|fail)|^not ok|^✖' "$W/unit.out" | tr '\n' ' '; echo "(unit: stripe, ratelimit, proxy, seal, logguard)"
node --env-file="$D/env/$ENVN.env" --test tests/privileges.test.mjs > "$W/priv.out" 2>&1 || F=1; grep -E '^(not )?ok|^✔|^✖|^(# |ℹ )(pass|fail|skipped)' "$W/priv.out"
npm run build >/dev/null 2>&1 || die "build fallita"
NOTES_MAX_PENDING=1000 NOTES_MAX_PER_DAY=1000 npx next start -H 127.0.0.1 -p "$PA" >app.log 2>&1 & A=$!   # PA: quota alta per i test che creano molte note; PB resta ai limiti di default (test quota)
STRIPE_NOTE_WEBHOOK_SECRET= npx next start -H 127.0.0.1 -p "$PB" >app2.log 2>&1 & B=$!
sleep 8
BASE_URL=http://127.0.0.1:$PA LOG=app.log node tests/logvolume.mjs 2>&1 | sed 's/^/logvolume: /'   # R7-2/R7-5: volume di log dei login errati e NUL
BASE_URL=http://127.0.0.1:$PA BASE_NOSECRET=http://127.0.0.1:$PB node --env-file="$D/env/$ENVN.env" --test tests/integration.test.mjs > "$W/integration.out" 2>&1 || F=1; grep -E '^(not )?ok|^✔|^✖|^(# |ℹ )(pass|fail)|error:|expected:|actual:|!==|^    [A-Za-z0-9]' "$W/integration.out"
[ "$F" = 0 ] || die "test FALLITI (esito reale di node --test): vedi i not ok sopra e $W/*.out"
