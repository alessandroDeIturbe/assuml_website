#!/bin/sh
# Migrazioni con utente amministratore, poi ruolo app. Uso: deploy/migrate.sh <env> [dir_progetto]  (DB_NAME sovrascrive il database)
set -eu
. "$(dirname "$0")/lib.sh"; load_env "$1"
export PATH=/opt/homebrew/opt/node@22/bin:$PATH
cd "${2:-$D/..}"
DATABASE_URL="$ADMIN_DB_URL" npx prisma migrate deploy >/dev/null
"$D/db-roles.sh" "$1"
echo "migrazioni applicate"
