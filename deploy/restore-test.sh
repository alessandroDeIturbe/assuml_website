#!/bin/sh
# Restore in ambiente isolato (DB <db>_restore + bucket <bucket>-restore) e verifica FAIL-CLOSED:
#  1 autenticità (GCM), 2 sha256 del backup, 3 ogni chiave referenziata dal DB ripristinato è nel manifest,
#  4 ogni oggetto ripristinato coincide (dimensione+sha256) con il manifest, 5 stesso numero di oggetti.
# Uso: deploy/restore-test.sh <env> [file.enc]   Override: DB_NAME, BACKUP_BUCKET (devono coincidere con quelli del backup)
set -eu
. "$(dirname "$0")/lib.sh"; load_env "${1:?env}"
OUT=$DEPLOY_HOME/backups/$ENVN; F=${2:-$(ls -t "$OUT"/*_backup.tar.enc 2>/dev/null | head -1)}
[ -n "$F" ] && [ -f "$F" ] || die "nessun backup in $OUT"
[ -d "$D/../node_modules/@aws-sdk/client-s3" ] || die "node_modules mancante: esegui 'npm ci' nella radice"
E=$(sha_ok "$F") || die "checksum del backup: $E"   # A06-03: .sha256 obbligatorio e legato al file; prima di qualsiasi decifratura
trap 'stage_close' EXIT; trap 'exit 130' INT HUP; trap 'exit 143' TERM
stage_open "stage-restore-$ENVN-$(date +%Y%m%d_%H%M%S)-$$" || exit $?; W=$STAGE_MP   # A06-01: dati in chiaro in un disco RAM (riduce le tracce, non le esclude)
node "$D/seal.mjs" dec "$F" "$W/bundle.tar" "$D/env/backup.key" || die "backup non autentico: ripristino rifiutato"
tar -C "$W" -xf "$W/bundle.tar"
DB=${DB_NAME:-$POSTGRES_DB}; BK=${BACKUP_BUCKET:-$MINIO_BUCKET}; RND=$(openssl rand -hex 3); RDB="${DB}_restore_$RND"; RB="${BK}-restore-$RND"   # risorse nuove a ogni run: nulla viene cancellato
dc exec -T db psql -U "$POSTGRES_USER" -d postgres -qc "CREATE DATABASE \"$RDB\""
dc exec -T db pg_restore -U "$POSTGRES_USER" -d "$RDB" --no-owner < "$W/db.dump"
(cd "$D/.." && node --env-file="$D/env/$ENVN.env" "$D/s3-sync.mjs" up "$W/files" "$RB")
q() { dc exec -T db psql -U "$POSTGRES_USER" -d "$RDB" -Atc "$1"; }
echo "restore: Note=$(q 'select count(*) from "Note"') Purchase=$(q 'select count(*) from "Purchase"') User=$(q 'select count(*) from "User"')"
q 'select "fileKey" from "Note" where status = '"'"'APPROVED'"'"' union select "receiptKey" from "Purchase" where "receiptKey" is not null' | sort -u > "$W/refs.txt"
cut -f1 "$W/manifest.tsv" | sort -u > "$W/have.txt"
FAIL=0
N=$(comm -23 "$W/refs.txt" "$W/have.txt" | grep -c . || true)
if [ "$N" != 0 ]; then
  if grep -q '"dangling_allowed":true' "$W/meta.json" && [ "${ALLOW_DANGLING:-}" = 1 ]; then echo "AVVISO: $N chiavi referenziate assenti dal backup (consentito esplicitamente)"
  else echo "RESTORE KO: $N chiavi referenziate dal DB assenti dal backup:"; comm -23 "$W/refs.txt" "$W/have.txt" | head -5; FAIL=1; fi
fi
(cd "$D/.." && node --env-file="$D/env/$ENVN.env" "$D/s3-sync.mjs" down "$W/check" "$RB" "$W/restored.tsv" >/dev/null)
cmp -s "$W/manifest.tsv" "$W/restored.tsv" || { echo "RESTORE KO: oggetti ripristinati diversi dal manifest (contenuto/numero)"; diff "$W/manifest.tsv" "$W/restored.tsv" | head -5; FAIL=1; }
[ "$FAIL" = 0 ] && echo "RESTORE OK [DB $RDB, bucket $RB, staging in chiaro in RAM, rilasciato]: DB e $(wc -l < "$W/manifest.tsv" | tr -d ' ') oggetti verificati (sha256) e chiavi referenziate presenti" || exit 1
