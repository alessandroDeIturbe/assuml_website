#!/bin/sh
# Test dello scheduler backup SOLO MAC su un ambiente DEDICATO di prova (rifiuta prod/test). Uso: sh deploy/test-backup-schedule.sh <env>
# Fixture sintetiche COERENTI nuove (ogni riga del DB referenzia un oggetto realmente caricato), SENZA override (ALLOW_DANGLING non impostato). Nessuna cancellazione.
# Verifica: backup + verifica sha256/GCM, permessi, restore isolato con confronto DB e oggetti, manomissione, errore DB giù, guardia spazio, lock, opt-in dell'agente, agente launchd reale.
set -eu
. "$(dirname "$0")/lib.sh"; load_env "${1:?uso: test-backup-schedule.sh <env dedicato>}"
case "$ENVN" in prod|test) die "env $ENVN non ammesso: usa un ambiente dedicato di prova";; esac
unset BACKUP_REMOTE REQUIRE_OFFSITE ALLOW_DANGLING BACKUP_VERIFY_RESTORE BACKUP_MIN_FREE_GB BACKUP_AGENT
export PATH=/opt/homebrew/opt/node@22/bin:$PATH BG_ENV=$ENVN TRUST_CF=0
ok() { echo "OK  $1"; }; ko() { echo "KO  $1"; exit 1; }
JOB="$D/backup-scheduled.sh"; S="$D/state/$ENVN"; BK="$DEPLOY_HOME/backups/$ENVN"; RND=$(openssl rand -hex 3)
W="$DEPLOY_HOME/work/sched-$ENVN-$RND"; mkdir -p "$W"; chmod 700 "$DEPLOY_HOME/work" "$W"
nbk() { find "$BK" -maxdepth 1 -name '*_backup.tar.enc' 2>/dev/null | wc -l | tr -d ' '; }
run() { set +e; sh "$JOB" "$ENVN" "$@" > "$W/run.out" 2>&1; RC=$?; set -e; }
[ -f "$JOB" ] || ko "manca $JOB (scheduler backup non implementato)"
wait_ready 30 || ko "stack $ENVN non pronto"
# ---- fixture sintetiche coerenti ----
mkdir -p "$W/seed/notes/sched-$RND" "$W/seed/payment-receipts/sched-$RND"
printf '%%PDF-1.4\nSCHED %s uno\n%%%%EOF' "$RND" > "$W/seed/notes/sched-$RND/n1.pdf"
printf '%%PDF-1.4\nSCHED %s due con piu contenuto 0123456789\n%%%%EOF' "$RND" > "$W/seed/notes/sched-$RND/n2.pdf"
printf '\211PNG\r\n\032\nSCHED ricevuta %s' "$RND" > "$W/seed/payment-receipts/sched-$RND/r1.png"
(cd "$D/.." && node --env-file="$ENVF" "$D/s3-sync.mjs" up "$W/seed" "$MINIO_BUCKET" >/dev/null)
dc exec -T db psql -v ON_ERROR_STOP=1 -q -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "INSERT INTO \"User\"(id,email,name) VALUES ('sched-$RND-u1','sched-$RND-u1@example.test','Sintetico A'),('sched-$RND-u2','sched-$RND-u2@example.test','Sintetico B'); INSERT INTO \"Note\"(id,title,\"fileKey\",\"authorId\",status,\"updatedAt\") VALUES ('sched-$RND-n1','S1','notes/sched-$RND/n1.pdf','sched-$RND-u1','APPROVED',now()),('sched-$RND-n2','S2','notes/sched-$RND/n2.pdf','sched-$RND-u1','APPROVED',now()); INSERT INTO \"Purchase\"(id,\"userId\",\"noteId\",\"stripeId\",\"amountPaid\",\"receiptKey\") VALUES ('sched-$RND-p1','sched-$RND-u2','sched-$RND-n1','sched_stripe_$RND',100,'payment-receipts/sched-$RND/r1.png');"
ok "fixture sintetiche coerenti inserite (3 oggetti, 2 utenti, 2 note APPROVED, 1 acquisto con ricevuta)"
snap() { for t in User Note Purchase; do dc exec -T db psql -U "$POSTGRES_USER" -d "$1" -Atc "select '$t', count(*), md5(coalesce(string_agg(x::text,'|' order by id),'')) from \"$t\" x"; done; }
snap "$POSTGRES_DB" > "$W/src.db.txt"
(cd "$D/.." && node --env-file="$ENVF" "$D/s3-sync.mjs" down "$W/src-objects" "$MINIO_BUCKET" "$W/src.manifest.tsv" >/dev/null)

# ---- 1. esecuzione pianificata (manuale) ----
nplain() { find "$DEPLOY_HOME/work" -maxdepth 1 \( -name "backup-$ENVN-*" -o -name "restore-$ENVN-*" \) 2>/dev/null | wc -l | tr -d ' '; }; nram() { mount | grep -c 'assuml-stage' || true; }
P0=$(nplain); B0=$(nbk); run
[ "$RC" = 0 ] && [ "$(nbk)" = $((B0+1)) ] && ok "scheduler: backup creato e verificato (exit 0)" || { cat "$W/run.out"; ko "scheduler: backup non riuscito (rc=$RC)"; }
F=$(ls -t "$BK"/*_backup.tar.enc | head -1)
[ "$(nplain)" = "$P0" ] && [ "$(nram)" = 0 ] && ok "A06-01: nessuna nuova cartella in chiaro in work/ e nessun disco RAM residuo dopo il backup" || ko "A06-01: residuo in chiaro/RAM dopo il backup (work $P0 -> $(nplain), ram $(nram))"
[ "$(stat -f %Lp "$F")" = 600 ] && [ "$(stat -f %Lp "$BK")" = 700 ] && ok "permessi: backup 600, cartella backup 700" || ko "permessi backup ($(stat -f %Lp "$F") / $(stat -f %Lp "$BK"))"
( cd "$BK" && shasum -a 256 -c "$(basename "$F").sha256" >/dev/null 2>&1 ) && ok "checksum sha256 del backup valido" || ko "checksum"
[ "$(stat -f %Lp "$S/backup-scheduled.log")" = 600 ] && grep -q ' OK: ' "$S/backup-scheduled.log" && ok "log dello scheduler a 600 con esito OK" || ko "log scheduler"
grep -q 'copia remota: NESSUNA' "$S/backup-scheduled.log" && ok "il log dichiara: nessuna copia remota (solo Mac)" || ko "manca la dichiarazione solo-Mac"
BG_ENV=$ENVN sh "$D/bg.sh" status 2>&1 | grep -q 'backup: ultimo ok' && ok "bg.sh status: backup ok" || ko "bg.sh status non mostra il backup ok"
BG_ENV=$ENVN sh "$D/bg.sh" status 2>&1 | grep -qE 'ATTENZIONE backup: (OBSOLETO|ASSENTE)' && ko "R17-2: backup appena fatto segnalato obsoleto/assente" || ok "R17-2: backup appena fatto non segnalato come obsoleto/assente"
grep -qE 'ATTENZIONE dati in chiaro|work in chiaro: nessuno' "$S/backup-scheduled.log" && ok "R17-1: il log dello scheduler riporta lo stato dei dati in chiaro in work/ (residui PRECEDENTI segnalati, nessuna cancellazione)" || ko "R17-1: il log non riporta i dati in chiaro"
BG_ENV=$ENVN sh "$D/bg.sh" status 2>&1 | grep -qE 'ATTENZIONE dati in chiaro: [0-9]+ cartelle|work in chiaro: nessuno' && ok "R17-1: bg.sh status riporta lo stato dei dati in chiaro (residui precedenti)" || ko "R17-1: bg.sh status non riporta i dati in chiaro"
# review round18: `du` che fallisce DOPO il successo del backup non deve terminare il job (exit 0, backup creato) né nascondere la misura mancante
mkdir -p "$W/shimdu"; printf '#!/bin/sh\nexit 1\n' > "$W/shimdu/du"; chmod +x "$W/shimdu/du"; B9=$(nbk); sleep 1
set +e; PATH="$W/shimdu:$PATH" sh "$JOB" "$ENVN" > "$W/du.out" 2>&1; RC=$?; set -e
[ "$RC" = 0 ] && [ "$(nbk)" = $((B9+1)) ] && grep -q 'NON misurabile' "$W/du.out" && ok "R18: du fallito dopo il successo del backup: job exit 0, backup creato, misura mancante dichiarata" || { cat "$W/du.out"; ko "R18: du fallito: job interrotto o misura nascosta (rc=$RC)"; }
# round19: `du` con output PARZIALE ma exit != 0 = misura NON disponibile (il valore parziale non va mostrato come misura), job exit 0
printf '#!/bin/sh\necho "999\t$2"\nexit 1\n' > "$W/shimdu/du"; B10=$(nbk); sleep 1
set +e; PATH="$W/shimdu:$PATH" sh "$JOB" "$ENVN" > "$W/du2.out" 2>&1; RC=$?; set -e
[ "$RC" = 0 ] && [ "$(nbk)" = $((B10+1)) ] && grep -q 'NON misurabile' "$W/du2.out" && ! grep -q ' 999 KB' "$W/du2.out" && ok "R19: du parziale+exit!=0 dopo il backup: job exit 0, misura dichiarata non disponibile, valore parziale scartato" || { cat "$W/du2.out"; ko "R19: du parziale trattato come misura valida (rc=$RC)"; }
# round20: `du` con zeri iniziali (08) o numero troppo lungo = misura NON disponibile, ma il numero di backup presenti è sempre dichiarato
for v in 08 99999999999999999999; do
  printf '#!/bin/sh\necho "%s\t$2"\nexit 0\n' "$v" > "$W/shimdu/du"; B11=$(nbk); sleep 1
  set +e; PATH="$W/shimdu:$PATH" sh "$JOB" "$ENVN" > "$W/du3.out" 2>&1; RC=$?; set -e
  [ "$RC" = 0 ] && [ "$(nbk)" = $((B11+1)) ] && grep -q 'backup presenti: [0-9]* (dimensione NON misurabile' "$W/du3.out" && ok "R20: du='$v': job exit 0, presenza dichiarata, misura NON disponibile" || { cat "$W/du3.out"; ko "R20: du='$v' (rc=$RC)"; }
done

# ---- 1b. round 25: pubblicazione solo dopo verifica; backup manuale sovrapposto ----
BKSH=${BACKUP_SH_UNDER_TEST:-$D/backup.sh}; J0=$(cat "$BK/last_backup.json"); nB=$(nbk); sleep 1
mkdir -p "$W/shimnode"; printf '#!/bin/sh\n[ "$2" = chk ] && exit 1\nexec /opt/homebrew/opt/node@22/bin/node "$@"\n' > "$W/shimnode/node"; chmod +x "$W/shimnode/node"
set +e; NODE_DIR="$W/shimnode" sh "$BKSH" "$ENVN" > "$W/shim.out" 2>&1; RC=$?; set -e
[ "$RC" != 0 ] && [ "$(cat "$BK/last_backup.json")" = "$J0" ] && grep -q 'NON verificato' "$BK/last_failure.txt" && ok "round25: backup che non supera la verifica (GCM) NON diventa 'ultimo ok': last_backup.json invariato, fallimento registrato" || { cat "$W/shim.out"; ko "round25: last_backup.json aggiornato prima/senza verifica (rc=$RC)"; }
sleep 1; sh "$JOB" "$ENVN" >/dev/null 2>&1 || ko "ripresa dopo verifica fallita"
perl -e 'use Fcntl qw(:flock); open(my $f,">>",$ARGV[0]) or exit 2; flock($f,LOCK_EX|LOCK_NB) or exit 75; sleep 60' "$S/backup-scheduled.flock" & HP=$!; sleep 1; cp "$BK/last_failure.txt" "$W/lf.before"; nB=$(nbk); sleep 1
set +e; sh "$BKSH" "$ENVN" > "$W/ovl.out" 2>&1; RC=$?; set -e; kill "$HP" 2>/dev/null || true; wait "$HP" 2>/dev/null || true
[ "$RC" = 75 ] && [ "$(nbk)" = "$nB" ] && cmp -s "$W/lf.before" "$BK/last_failure.txt" && ok "round25: backup manuale con lock occupato dallo scheduler = exit 75, nessun nuovo backup, nessun falso last_failure" || { cat "$W/ovl.out"; ko "round25: backup manuale sovrapposto (rc=$RC)"; }
P0=$(nplain); sleep 1

# ---- 2. restore isolato e confronto indipendente DB/oggetti ----
set +e; sh "$D/restore-test.sh" "$ENVN" "$F" > "$W/rest.out" 2>&1; rc=$?; set -e
grep -q '^RESTORE OK' "$W/rest.out" && [ "$rc" = 0 ] || { cat "$W/rest.out"; ko "restore-test del backup pianificato"; }
[ "$(nplain)" = "$P0" ] && [ "$(nram)" = 0 ] && ok "A06-01: il restore non lascia cartelle in chiaro né dischi RAM" || ko "A06-01: residuo dopo il restore"
RDB=$(sed -n 's/^RESTORE OK \[DB \([^,]*\),.*/\1/p' "$W/rest.out"); RB=$(sed -n 's/^RESTORE OK \[DB [^,]*, bucket \([^,]*\),.*/\1/p' "$W/rest.out")
snap "$RDB" > "$W/restored.db.txt"; diff "$W/src.db.txt" "$W/restored.db.txt" >/dev/null && ok "restore: DB identico (conteggi e hash per tabella: $(awk -F'|' '{printf "%s=%s ", $1, $2}' "$W/restored.db.txt"))" || ko "restore: DB diverso"
(cd "$D/.." && node --env-file="$ENVF" "$D/s3-sync.mjs" down "$W/restored-objects" "$RB" "$W/restored.manifest.tsv" >/dev/null)
diff "$W/src.manifest.tsv" "$W/restored.manifest.tsv" >/dev/null && diff -r "$W/src-objects" "$W/restored-objects" >/dev/null && diff -r "$W/seed/notes/sched-$RND" "$W/restored-objects/notes/sched-$RND" >/dev/null && diff -r "$W/seed/payment-receipts/sched-$RND" "$W/restored-objects/payment-receipts/sched-$RND" >/dev/null && ok "restore: oggetti identici (manifest sha256 dell'intero bucket, albero, fixture di questo giro)" || ko "restore: oggetti diversi"

# ---- 3. manomissione ----
node -e "const fs=require('fs');const b=fs.readFileSync(process.argv[1]);b[Math.floor(b.length/2)]^=1;fs.writeFileSync(process.argv[2],b,{mode:0o600})" "$F" "$W/tamper.enc"
run --verify "$F"; [ "$RC" = 0 ] && ok "verify: backup integro accettato" || { cat "$W/run.out"; ko "verify del backup integro fallita"; }
run --verify "$W/tamper.enc"; [ "$RC" = 4 ] && ok "verify: backup manomesso rifiutato (exit 4, GCM)" || { cat "$W/run.out"; ko "verify del backup manomesso: rc=$RC"; }
find "$W" -maxdepth 1 -name 'tamper.enc.*' | grep -q . && ko "la verifica ha lasciato file accanto al backup" || ok "la verifica non scrive file (nessun testo in chiaro)"

# ---- 4. errore: DB fermo ----
dc stop db >/dev/null 2>&1; B1=$(nbk); run
[ "$(nplain)" = "$P0" ] && [ "$(nram)" = 0 ] && ok "A06-01: backup fallito (DB fermo): nessun residuo in chiaro né disco RAM" || ko "A06-01: residuo dopo backup fallito"
[ "$RC" != 0 ] && [ "$(nbk)" = "$B1" ] && [ -s "$BK/last_failure.txt" ] && ok "DB fermo: scheduler fallisce (rc=$RC), nessun backup parziale, last_failure.txt scritto" || { cat "$W/run.out"; ko "gestione errore DB fermo"; }
BG_ENV=$ENVN sh "$D/bg.sh" status 2>&1 | grep -q 'ATTENZIONE backup: ULTIMO TENTATIVO FALLITO' && ok "bg.sh status segnala il tentativo fallito" || ko "bg.sh status non segnala il fallimento"
dc start db >/dev/null 2>&1; wait_ready 40 || ko "stack non ripartito"; sleep 1; run
[ "$RC" = 0 ] && BG_ENV=$ENVN sh "$D/bg.sh" status 2>&1 | grep -q 'backup: ultimo ok' && ok "dopo il ripristino del DB il backup riesce e lo status torna ok" || { cat "$W/run.out"; ko "ripresa dopo errore"; }

# ---- 5. guardia spazio ----
B2=$(nbk); set +e; BACKUP_MIN_FREE_GB=999999 sh "$JOB" "$ENVN" > "$W/run.out" 2>&1; RC=$?; set -e   # comando ESTERNO: l'assegnazione davanti a una funzione resterebbe attiva in sh
[ "$RC" = 3 ] && [ "$(nbk)" = "$B2" ] && grep -q 'spazio' "$BK/last_failure.txt" && ok "spazio insufficiente: backup NON eseguito (exit 3), motivo in last_failure.txt" || { cat "$W/run.out"; ko "guardia spazio (rc=$RC)"; }
sleep 1; run; [ "$RC" = 0 ] || ko "ripresa dopo guardia spazio"

# ---- 6. lock: un'altra esecuzione in corso ----
# lock flock del sistema (A06-03): un finto scheduler vivo tiene il lock sul file reale dello scheduler; poi muore (kill) e il lock è libero senza interventi
LKF="$S/backup-scheduled.flock"; B3=$(nbk)
perl -e 'use Fcntl qw(:flock); open(my $f,">>",$ARGV[0]) or exit 2; flock($f,LOCK_EX|LOCK_NB) or exit 75; sleep 60' "$LKF" & DP=$!; sleep 1; run
kill "$DP" 2>/dev/null || true; wait "$DP" 2>/dev/null || true
[ "$RC" = 0 ] && [ "$(nbk)" = "$B3" ] && grep -q 'SALTATO' "$W/run.out" && ok "lock: esecuzione già in corso = saltata (exit 0), nessun backup doppio" || { cat "$W/run.out"; ko "lock"; }
sleep 1; run; [ "$RC" = 0 ] && [ "$(nbk)" = $((B3+1)) ] && ok "lock rilasciato dal kernel alla morte del titolare: il backup riparte" || ko "lock non rilasciato"

# ---- 7. opt-in: l'agente backup NON è tra quelli installati di default ----
sh "$D/launchd.sh" list "$ENVN" | grep -qw backup && ko "l'agente backup è installato di default (deve essere opt-in)" || ok "launchd.sh install di default NON include l'agente backup"
BACKUP_AGENT=1 sh "$D/launchd.sh" list "$ENVN" | grep -qw backup && ok "con BACKUP_AGENT=1 l'agente backup è incluso" || ko "BACKUP_AGENT=1 non include backup"

# ---- 8. agente launchd reale (solo env dedicato) ----
P="$HOME/Library/LaunchAgents/ch.assuml.$ENVN.backup.plist"; L="ch.assuml.$ENVN.backup"
[ ! -f "$P.removed" ] || cp -p "$P.removed" "$P.$(date +%Y%m%d_%H%M%S)_pre-modification.removed"
BACKUP_HOUR=3 BACKUP_MINUTE=30 LAUNCHD_ONLY=backup sh "$D/launchd.sh" install "$ENVN" >/dev/null 2>&1 || ko "install dell'agente backup"
plutil -lint "$P" >/dev/null && [ "$(plutil -extract StartCalendarInterval.Hour raw "$P")" = 3 ] && [ "$(plutil -extract StartCalendarInterval.Minute raw "$P")" = 30 ] && ok "agente backup: plist valido, 03:30 ogni giorno" || ko "plist agente backup"
launchctl print "gui/$(id -u)/$L" 2>/dev/null | grep -q calendarinterval && ok "agente backup caricato in launchd con calendario" || ko "agente non caricato"
grep -q "$POSTGRES_PASSWORD" "$P" && ko "il plist contiene un segreto" || ok "il plist non contiene segreti"
[ "$(stat -f %Lp "$S/launchd-backup.log")" = 600 ] && ok "launchd-backup.log creato a 600" || ko "permessi launchd-backup.log"
B4=$(nbk); launchctl kickstart "gui/$(id -u)/$L"; i=0; until [ "$(nbk)" -gt "$B4" ]; do i=$((i+1)); [ $i -gt 120 ] && break; sleep 1; done
[ "$(nbk)" -gt "$B4" ] && [ "$(stat -f %Lp "$(ls -t "$BK"/*_backup.tar.enc | head -1)")" = 600 ] && ok "agente backup eseguito da launchd: nuovo backup creato (600)" || ko "l'agente launchd non ha prodotto il backup"
BACKUP_HOUR=3 BACKUP_MINUTE=30 LAUNCHD_ONLY=backup sh "$D/launchd.sh" uninstall "$ENVN" >/dev/null 2>&1; launchctl print "gui/$(id -u)/$L" >/dev/null 2>&1 && ko "agente backup ancora caricato dopo uninstall" || ok "agente backup disinstallato (plist rinominato .removed)"
echo "BACKUP-SCHEDULE: tutti i test OK (calendario provato solo con kickstart; tick 03:30 non osservato; solo Mac)"
