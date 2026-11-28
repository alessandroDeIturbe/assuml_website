#!/bin/sh
# Avvia uno slot (usato da bg.sh e launchd). Uso: run-slot.sh <env> <release_dir> <porta>
# NODE_ENV=production forzato, bind solo 127.0.0.1, DB/storage con credenziali APPLICATIVE a privilegi ridotti se presenti nell'env.
# DATABASE_URL_OVERRIDE / MINIO_SECRET_KEY_OVERRIDE: solo per test di health check negativi.
set -eu
. "$(dirname "$0")/lib.sh"; load_env "$1"; REL=$2; PORT=$3
# SECURITY_EPOCH anche all'avvio (launchd riavvia la release registrata): sotto soglia = non parte, exit 0 (launchd non rilancia)
epoch_ok "$REL" || exit 0
# build completa (.build-ok) anche all'avvio/boot, non solo in bg.sh start: una release incompleta o rimpiazzata non parte (exit 0: launchd non rilancia)
[ -f "$REL/.build-ok" ] || { echo "release $(basename "$REL") incompleta (manca .build-ok): non avviata"; exit 0; }
export DATABASE_URL="${DATABASE_URL_OVERRIDE:-$APP_DB_URL}"
export MINIO_ENDPOINT="http://127.0.0.1:$MINIO_PORT"
export MINIO_ACCESS_KEY="${S3_APP_KEY:-$MINIO_ROOT_USER}" MINIO_SECRET_KEY="${MINIO_SECRET_KEY_OVERRIDE:-${S3_APP_SECRET:-$MINIO_ROOT_PASSWORD}}"
export NODE_ENV=production NEXT_PUBLIC_BASE_URL="${NEXT_PUBLIC_BASE_URL:-http://127.0.0.1:$PORT}"
# l'app non deve vedere le credenziali amministrative
unset POSTGRES_PASSWORD MINIO_ROOT_PASSWORD APP_DB_PASSWORD S3_APP_SECRET
cd "$REL" && exec node node_modules/next/dist/bin/next start -H 127.0.0.1 -p "$PORT"
