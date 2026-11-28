#!/bin/sh
# Ruolo applicativo Postgres a privilegi ridotti: solo DML su tabelle, nessun DDL, nessun accesso a _prisma_migrations.
# Eseguire DOPO le migrazioni (migrate.sh lo fa). Uso: deploy/db-roles.sh <env>
set -eu
. "$(dirname "$0")/lib.sh"; load_env "$1"
[ -n "${APP_DB_USER:-}" ] || { echo "env senza APP_DB_USER: nessun ruolo creato"; exit 0; }
DB=${DB_NAME:-$POSTGRES_DB}
{
  printf '\\set u %s\n\\set pw %s\n\\set db %s\n\\set adm %s\n' "'$APP_DB_USER'" "'$APP_DB_PASSWORD'" "'$DB'" "'$POSTGRES_USER'"
  cat <<'SQL'
SELECT format('CREATE ROLE %I LOGIN', :'u') WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = :'u') \gexec
SELECT format('ALTER ROLE %I LOGIN PASSWORD %L NOSUPERUSER NOCREATEDB NOCREATEROLE', :'u', :'pw') \gexec
SELECT format('GRANT CONNECT ON DATABASE %I TO %I', :'db', :'u') \gexec
SELECT format('GRANT USAGE ON SCHEMA public TO %I', :'u') \gexec
SELECT format('REVOKE CREATE ON SCHEMA public FROM %I', :'u') \gexec
SELECT format('GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO %I', :'u') \gexec
SELECT format('GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO %I', :'u') \gexec
SELECT format('REVOKE ALL ON TABLE public."_prisma_migrations" FROM %I', :'u') \gexec
SELECT format('ALTER DEFAULT PRIVILEGES FOR ROLE %I IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO %I', :'adm', :'u') \gexec
SELECT format('ALTER DEFAULT PRIVILEGES FOR ROLE %I IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO %I', :'adm', :'u') \gexec
SQL
} | dc exec -T db psql -v ON_ERROR_STOP=1 -q -U "$POSTGRES_USER" -d "$DB" >/dev/null
echo "ruolo $APP_DB_USER configurato su $DB"
