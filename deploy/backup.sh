#!/bin/sh
# Backup coerente e AUTENTICATO di DB + file. Fail-closed: si rifiuta se il DB referenzia file assenti dallo storage (ALLOW_DANGLING=1 per forzare).
# Riferimenti OBBLIGATORI: note APPROVED + ricevute dei pagamenti. Le altre note (PENDING_APPROVAL/REJECTED) senza file sono solo un AVVISO: un upload abbandonato non deve poter bloccare i backup.
# Ogni uscita non-zero scrive $OUT/last_failure.txt (visibile in `bg.sh status`). Ordine: riferimenti (DB) -> pg_dump -> copia bucket (superset). Manifest sha256 incluso. Cifratura AES-256-GCM (deploy/seal.mjs). A06-01: staging in RAM (lib.sh stage_open; BACKUP_STAGE_MB, ~2x i dati; BACKUP_STAGE=disk = vecchio comportamento esplicito).
# Uso: deploy/backup.sh <env> [dir]   Override: DB_NAME, BACKUP_BUCKET. Copia fuori dal Mac: BACKUP_REMOTE (rsync target); REQUIRE_OFFSITE=1 la rende obbligatoria.
set -eu
. "$(dirname "$0")/lib.sh"; load_env "${1:?env}"
OUT=${2:-$DEPLOY_HOME/backups/$ENVN}; DB=${DB_NAME:-$POSTGRES_DB}; BK=${BACKUP_BUCKET:-$MINIO_BUCKET}
[ -d "$D/../node_modules/@aws-sdk/client-s3" ] || die "node_modules mancante in $D/..: esegui 'npm ci' nella radice del progetto"
mkdir -p "$OUT"; chmod 700 "$OUT"
REASON='uscita anomala (vedi output)'
trap 'rc=$?; stage_close; [ $rc = 0 ] || [ "${BUSY:-}" = 1 ] || printf "time=%s\nrc=%s\nreason=%s\n" "$(date +%Y%m%d_%H%M%S)" "$rc" "$REASON" > "$OUT/last_failure.txt"' EXIT; trap 'exit 130' INT HUP; trap 'exit 143' TERM
# A06-03: lock COMUNE con lo scheduler (se lanciato da lui eredita l'fd 9 già bloccato): un backup manuale non si sovrappone mai a un altro. Occupato = exit 75 SENZA scrivere last_failure.txt (non è un fallimento del backup).
( umask 077; mkdir -p "$D/state/$ENVN" ); chmod 700 "$D/state/$ENVN"; set +e; lock_acquire "$(backup_lock_file "$ENVN")"; _lr=$?; set -e
case "$_lr" in 0) ;; 75) BUSY=1; echo "backup già in corso (lock occupato): questo giro NON eseguito" >&2; exit 75;; *) REASON="lock non acquisibile (rc=$_lr)"; exit 6;; esac
REASON="stack $ENVN non in esecuzione (db)"; command -v docker >/dev/null && dc ps --status running --services 2>/dev/null | grep -q '^db$' || { echo "ERRORE: $REASON" >&2; exit 1; }
[ -f "$D/env/backup.key" ] || { umask 077; openssl rand -base64 32 > "$D/env/backup.key"; echo "creata deploy/env/backup.key: CUSTODIRLA FUORI DAL MAC (senza non si ripristina)"; }
T=$(date +%Y%m%d_%H%M%S); REASON="staging RAM non creato (vedi output; BACKUP_STAGE_MB)"; stage_open "stage-backup-$ENVN-$T-$$" || exit $?; W=$STAGE_MP; mkdir "$W/files"   # A06-01: dump, file e tar in chiaro in un disco RAM (sparisce all'uscita; RIDUCE le tracce, non le esclude: swap/ibernazione)
REASON='uscita anomala (vedi output)'
q() { dc exec -T db psql -U "$POSTGRES_USER" -d "$DB" -Atc "$1"; }
q 'select "fileKey" from "Note" where status = '"'"'APPROVED'"'"' union select "receiptKey" from "Purchase" where "receiptKey" is not null' | sort -u > "$W/refs.txt"
q 'select "fileKey" from "Note" where status <> '"'"'APPROVED'"'"'' | sort -u > "$W/refs.optional.txt"
dc exec -T db pg_dump -U "$POSTGRES_USER" -Fc "$DB" > "$W/db.dump"
(cd "$D/.." && node --env-file="$D/env/$ENVN.env" "$D/s3-sync.mjs" down "$W/files" "$BK" "$W/manifest.tsv")
cut -f1 "$W/manifest.tsv" | sort -u > "$W/have.txt"
MISSING=$(comm -23 "$W/refs.txt" "$W/have.txt" | grep -c . || true)
WARN=$(comm -23 "$W/refs.optional.txt" "$W/have.txt" | grep -c . || true)
[ "$WARN" = 0 ] || echo "AVVISO: $WARN note non approvate (pending/rifiutate) senza file: upload non completato, non bloccano il backup" >&2
if [ "$MISSING" != 0 ] && [ "${ALLOW_DANGLING:-}" != 1 ]; then
  REASON="$MISSING file di note APPROVED/ricevute assenti dallo storage"
  echo "BACKUP RIFIUTATO: $MISSING file referenziati dal DB assenti dallo storage:" >&2; comm -23 "$W/refs.txt" "$W/have.txt" | head -5 >&2; exit 1
fi
cp "$W/refs.txt" "$W/refs.snapshot.txt"; printf '{"env":"%s","db":"%s","bucket":"%s","created":"%s","dangling_allowed":%s}\n' "$ENVN" "$DB" "$BK" "$T" "$([ "$MISSING" != 0 ] && echo true || echo false)" > "$W/meta.json"
tar -C "$W" -cf "$W/bundle.tar" db.dump files manifest.tsv refs.snapshot.txt meta.json
F="$OUT/${T}_backup.tar.enc"
node "$D/seal.mjs" enc "$W/bundle.tar" "$F" "$D/env/backup.key"
( cd "$OUT" && shasum -a 256 "$(basename "$F")" > "$(basename "$F").sha256" )
echo "backup: $F ($(wc -c < "$F" | tr -d ' ') byte, $(wc -l < "$W/manifest.tsv" | tr -d ' ') oggetti)"
echo "fingerprint chiave: $(shasum -a 256 "$D/env/backup.key" | cut -c1-12)  (verifica la copia custodita altrove con lo stesso valore)"
OFFSITE=false
if [ -n "${BACKUP_REMOTE:-}" ]; then rsync -a "$F" "$F.sha256" "$BACKUP_REMOTE/" && OFFSITE=true && echo "copiato su $BACKUP_REMOTE"; fi
[ "$OFFSITE" = true ] || { echo "ATTENZIONE: backup SOLO LOCALE (perdere il Mac = perdere dati). Imposta BACKUP_REMOTE." >&2; [ "${REQUIRE_OFFSITE:-}" != 1 ] || { REASON='copia remota obbligatoria (REQUIRE_OFFSITE=1) non eseguita'; exit 3; }; }
REASON="backup NON verificato (permessi/sha256/GCM): non pubblicato come ultimo ok"; publish_backup "$F" "$T" "$OFFSITE" "$OUT" || exit 4
echo "staging in chiaro: RAM, rilasciato all'uscita (nessuna cartella in chiaro persistente; swap/ibernazione possono lasciare tracce)"; case "$(fdesetup status 2>/dev/null)" in *"is On"*) ;; *) echo "AVVISO: FileVault non attivo (o non rilevabile): il disco non è cifrato a riposo" >&2;; esac
KEEP=${BACKUP_KEEP:-14}; OLD=$(ls -1t "$OUT"/*_backup.tar.enc 2>/dev/null | tail -n +$((KEEP+1)) || true); [ -z "$OLD" ] || { echo "backup oltre i $KEEP più recenti (NON cancellati, rimuovere a mano):"; echo "$OLD"; }
