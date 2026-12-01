#!/bin/sh
# V4: converte cisiamo e ramificazioni nella forma comune dei progetti. Uso: sh deploy/projects-v4.sh <env> [--apply]
# Credenziali solo nell'ambiente del processo (mai negli argomenti), come test-app.sh
set -eu
. "$(dirname "$0")/lib.sh"; load_env "$1"
export PATH=/opt/homebrew/opt/node@22/bin:$PATH
cd "$D/.."
ENVN="$1" DATABASE_URL="$APP_DB_URL" MINIO_ENDPOINT="http://127.0.0.1:$MINIO_PORT" MINIO_ACCESS_KEY="${S3_APP_KEY:-$MINIO_ROOT_USER}" MINIO_SECRET_KEY="${S3_APP_SECRET:-$MINIO_ROOT_PASSWORD}" \
  node deploy/projects-v4.mjs ${2:-}
