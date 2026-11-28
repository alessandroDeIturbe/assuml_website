#!/bin/sh
# A06-01/02/03: test ISOLATI (nessun Docker/DB/rete, dati sintetici) in un albero deploy temporaneo; backup.sh è sostituito da uno stub.
# Prova: staging in RAM senza residui su disco, monitor attivo (assente/vecchio/fallito/non consegnato), lock atomico, checksum fail-closed, validazione input, uninstall completo.
# Unica risorsa reale toccata: un agente launchd con etichetta UNICA ch.assuml.gtb<rnd>.* (installato e disinstallato). Nessuna cancellazione di file.
set -eu
D="$(cd "$(dirname "$0")" && pwd)"; export PATH=/opt/homebrew/opt/node@22/bin:$PATH
T=$(mktemp -d "${TMPDIR:-/tmp}/guardtest.XXXXXX"); ok() { echo "OK  $1"; }; ko() { echo "KO  $1"; exit 1; }
TD="$T/deploy"; mkdir -p "$TD/env" "$TD/state" "$T/node_modules/@aws-sdk/client-s3" "$T/home"
for f in lib.sh backup-scheduled.sh backup-monitor.sh restore-test.sh seal.mjs launchd.sh SECURITY_EPOCH; do [ ! -f "$D/$f" ] || cp "$D/$f" "$TD/$f"; done
printf 'COMPOSE_PROJECT_NAME=g\nPG_PORT=1\nPOSTGRES_USER=u\nPOSTGRES_PASSWORD=p\nPOSTGRES_DB=d\nMINIO_PORT=2\nMINIO_BUCKET=b\n' > "$TD/env/g.env"
openssl rand -base64 32 > "$TD/env/backup.key"
cat > "$TD/backup.sh" <<'STUB'
#!/bin/sh
set -eu
. "$(dirname "$0")/lib.sh"; load_env "$1"
OUT=$DEPLOY_HOME/backups/$ENVN; mkdir -p "$OUT"; chmod 700 "$OUT"; echo x >> "$DEPLOY_HOME/stub.count"; mkdir "$DEPLOY_HOME/inuse" 2>/dev/null || echo SOVRAPPOSTO >> "$DEPLOY_HOME/overlap"   # rivela due backup simultanei
[ -z "${STUB_LOCK:-}" ] || { set +e; lock_acquire "$(backup_lock_file "$ENVN")"; echo $? >> "$DEPLOY_HOME/lockrc"; set -e; }
[ -z "${STUB_RC:-}" ] || exit "$STUB_RC"
[ -z "${STUB_SLEEP:-}" ] || sleep "$STUB_SLEEP"
F="$OUT/$(date +%Y%m%d_%H%M%S)_$$_backup.tar.enc"; echo dati-sintetici > "$DEPLOY_HOME/stub.plain"; node "$D/seal.mjs" enc "$DEPLOY_HOME/stub.plain" "$F" "$D/env/backup.key"
case "${STUB_SHA:-ok}" in
  ok) (cd "$OUT" && shasum -a 256 "$(basename "$F")" > "$(basename "$F").sha256");;
  none) ;;
  other) echo altro > "$OUT/other.bin"; (cd "$OUT" && shasum -a 256 other.bin > "$(basename "$F").sha256");;   # sha256 VALIDO ma di un ALTRO file
  wrong) echo "0000000000000000000000000000000000000000000000000000000000000000  $(basename "$F")" > "$F.sha256";;
esac
rmdir "$DEPLOY_HOME/inuse" 2>/dev/null || true; echo "backup: $F (1 byte, 1 oggetti)"
STUB
chmod +x "$TD"/*.sh
HN=0; newhome() { HN=$((HN+1)); export ASSUML_DEPLOY_HOME="$T/home$HN"; mkdir -p "$ASSUML_DEPLOY_HOME"; }
export BACKUP_MIN_FREE_GB=0 TRUST_CF=0
sched() { set +e; sh "$TD/backup-scheduled.sh" g "$@" > "$T/run.out" 2>&1; RC=$?; set -e; }
lastf() { ls -t "$ASSUML_DEPLOY_HOME"/backups/g/*_backup.tar.enc | head -1; }

# ---------- A06-03 input ----------
newhome
set +e; sh "$TD/backup-scheduled.sh" ../env/g > "$T/run.out" 2>&1; RC=$?; set -e; [ "$RC" = 2 ] && ok "input: nome ambiente con percorso ('../env/g') rifiutato (exit 2)" || { cat "$T/run.out"; ko "input: env con percorso accettato (rc=$RC)"; }
for kv in BACKUP_MIN_FREE_GB=abc BACKUP_MIN_FREE_GB=99999999999999999999 BACKUP_KEEP=abc BACKUP_KEEP=08 BACKUP_MIN_FREE_GB=08 BACKUP_VERIFY_RESTORE=2 BACKUP_STAGE_MB=abc; do
  set +e; env "$kv" sh "$TD/backup-scheduled.sh" g > "$T/run.out" 2>&1; RC=$?; set -e; n=${kv%%=*}
  [ "$RC" = 2 ] && grep -q "$n" "$ASSUML_DEPLOY_HOME/backups/g/last_failure.txt" && [ ! -f "$ASSUML_DEPLOY_HOME/stub.count" ] && ok "input: $kv rifiutato (exit 2), motivo in last_failure.txt, nessun backup avviato" || { cat "$T/run.out"; ko "input: $kv non gestito (rc=$RC)"; }
done

# ---------- A06-03 lock (flock del sistema) ----------
# stress: 5 giri x 20 processi simultanei; mai due backup sovrapposti (stub rileva SOVRAPPOSTO), ogni processo exit 0, eseguiti + saltati = 20
for round in stale1 stale2 stale3 1 2 3 4 5; do
  case "$round" in stale*) true & DP=$!; wait "$DP" 2>/dev/null || true; LKD="$TD/state/g/backup-scheduled.lock"; [ -d "$LKD" ] || { mkdir "$LKD"; echo "$DP" > "$LKD/pid"; };; esac   # stato "stantio" ereditato dal vecchio schema (directory di lock con pid morto): non deve generare più proprietari
  newhome; : > "$T/rcs"; for p in 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16 17 18 19 20; do ( STUB_SLEEP=0.3 sh "$TD/backup-scheduled.sh" g > "$T/c$p.out" 2>&1; echo $? >> "$T/rcs" ) & done; wait
  n=$(wc -l < "$ASSUML_DEPLOY_HOME/stub.count" | tr -d ' '); s=$(cat "$T"/c*.out | grep -c 'SALTATO' || true); nz=$(grep -vc '^0$' "$T/rcs" || true)
  [ ! -f "$ASSUML_DEPLOY_HOME/overlap" ] && [ "$nz" = 0 ] && [ "$((n+s))" = 20 ] && [ "$n" -ge 1 ] && ok "lock: 20 avvii simultanei (giro $round): $n eseguiti in sequenza, $s saltati, nessuna sovrapposizione, tutti exit 0" || { cat "$T"/c*.out | head -20; ko "lock: giro $round: eseguiti $n, saltati $s, exit!=0 $nz, sovrapposizione=$([ -f "$ASSUML_DEPLOY_HOME/overlap" ] && echo SI || echo no)"; }
done
newhome; sh "$TD/backup-scheduled.sh" g >/dev/null 2>&1 && sh "$TD/backup-scheduled.sh" g >/dev/null 2>&1 && [ "$(wc -l < "$ASSUML_DEPLOY_HOME/stub.count" | tr -d ' ')" = 2 ] && ok "lock: rilasciato a fine esecuzione (due esecuzioni consecutive eseguono entrambe)" || ko "lock non rilasciato"
# ownership e kill -9: ucciso il processo principale, il lock resta finché VIVE un processo che ne tiene il descrittore (figlio orfano); alla morte dell'ultimo lo rilascia il kernel
newhome; STUB_SLEEP=2037 sh "$TD/backup-scheduled.sh" g > "$T/h.out" 2>&1 & HP=$!; i=0; until [ -f "$ASSUML_DEPLOY_HOME/stub.count" ] || [ $i -gt 50 ]; do i=$((i+1)); sleep 0.2; done
kill -9 "$HP" 2>/dev/null; pkill -9 -f "$TD/backup" 2>/dev/null || true; sleep 0.5; sched
[ "$RC" = 0 ] && grep -q SALTATO "$T/run.out" && ok "kill -9 del solo processo principale: il lock resta tenuto dal figlio orfano ancora vivo (saltato, nessuna sovrapposizione)" || { cat "$T/run.out"; ko "lock perso con un figlio ancora vivo (rc=$RC)"; }
pkill -9 -f "sleep 2037" 2>/dev/null || true; sleep 0.5; rmdir "$ASSUML_DEPLOY_HOME/inuse" 2>/dev/null || true; sched
[ "$RC" = 0 ] && ! grep -q SALTATO "$T/run.out" && [ ! -f "$ASSUML_DEPLOY_HOME/overlap" ] && ok "kill -9 di tutti i processi: lock rilasciato dal kernel, il backup successivo parte subito (nessuna pulizia manuale, nessun lock stantio)" || { cat "$T/run.out"; ko "lock non rilasciato dopo kill -9 (rc=$RC)"; }
# un contendente non può togliere il lock di un altro: file del lock mai cancellato né spostato
[ -f "$TD/state/g/backup-scheduled.flock" ] && ! ls "$TD/state/g" | grep -q 'flock.stale' && ok "lock: il file di lock non viene mai rimosso o rinominato (nessun takeover possibile)" || ko "file di lock rimosso/rinominato"
# BACKUP_LOCK_HELD falsificato dall'esterno non salta il lock
newhome; STUB_SLEEP=2 sh "$TD/backup-scheduled.sh" g > "$T/h2.out" 2>&1 & HP=$!; i=0; until [ -f "$ASSUML_DEPLOY_HOME/stub.count" ] || [ $i -gt 50 ]; do i=$((i+1)); sleep 0.2; done
set +e; BACKUP_LOCK_HELD=1 sh "$TD/backup-scheduled.sh" g > "$T/run.out" 2>&1; RC=$?; set -e; wait "$HP" 2>/dev/null || true
[ "$RC" = 0 ] && grep -q SALTATO "$T/run.out" && [ ! -f "$ASSUML_DEPLOY_HOME/overlap" ] && ok "BACKUP_LOCK_HELD falsificato dall'esterno non aggira il lock" || { cat "$T/run.out"; ko "lock aggirato con BACKUP_LOCK_HELD (rc=$RC)"; }

# ---------- A06-03 fail-closed del lock e dell'esecuzione ----------
mktree() { # <dir> [nostub]: copia dell'albero di prova (propria, in $T)
  mkdir -p "$1/env"; [ "${3:-}" = nostate ] || mkdir -p "$1/state"; for f in lib.sh backup-scheduled.sh backup-monitor.sh seal.mjs SECURITY_EPOCH; do cp "$TD/$f" "$1/$f"; done; cp "$TD/env/g.env" "$TD/env/backup.key" "$1/env/"; [ "${2:-}" = nostub ] || cp "$TD/backup.sh" "$1/backup.sh"
}
fcrun() { set +e; sh "$1/backup-scheduled.sh" g > "$T/run.out" 2>&1; RC=$?; set -e; }
mktree "$T/d_lockdir"; mkdir -p "$T/d_lockdir/state/g/backup-scheduled.flock"; newhome; fcrun "$T/d_lockdir"
[ "$RC" = 6 ] && grep -q '^rc=6' "$ASSUML_DEPLOY_HOME/backups/g/last_failure.txt" && grep -q 'lock' "$ASSUML_DEPLOY_HOME/backups/g/last_failure.txt" && [ ! -f "$ASSUML_DEPLOY_HOME/stub.count" ] && ok "lock non apribile (percorso è una directory): exit 6, motivo in last_failure.txt, backup NON eseguito" || { cat "$T/run.out"; ko "lock non apribile non gestito fail-closed (rc=$RC)"; }
mkdir -p "$T/shimperl"; printf '#!/bin/sh\nexit 127\n' > "$T/shimperl/perl"; chmod +x "$T/shimperl/perl"; mktree "$T/d_noperl"; newhome
set +e; PATH="$T/shimperl:$PATH" sh "$T/d_noperl/backup-scheduled.sh" g > "$T/run.out" 2>&1; RC=$?; set -e
[ "$RC" = 6 ] && grep -q 'lock' "$ASSUML_DEPLOY_HOME/backups/g/last_failure.txt" && [ ! -f "$ASSUML_DEPLOY_HOME/stub.count" ] && ok "perl assente/guasto (exit 127): exit 6 fail-closed, registrato, backup NON eseguito" || { cat "$T/run.out"; ko "perl assente non fail-closed (rc=$RC)"; }
mktree "$T/d_nostub" nostub; newhome; fcrun "$T/d_nostub"
[ "$RC" = 127 ] && grep -q '^rc=127' "$ASSUML_DEPLOY_HOME/backups/g/last_failure.txt" && ok "backup.sh inesistente: exit 127 registrato in last_failure.txt (mai exit 0)" || { cat "$T/run.out"; ko "backup.sh inesistente non registrato (rc=$RC)"; }
newhome; set +e; STUB_RC=75 sh "$TD/backup-scheduled.sh" g > "$T/run.out" 2>&1; RC=$?; set -e
[ "$RC" = 75 ] && ! grep -q SALTATO "$T/run.out" && grep -q '^rc=75' "$ASSUML_DEPLOY_HOME/backups/g/last_failure.txt" && ok "exit 75 di backup.sh = FALLIMENTO registrato, non confuso con lock occupato" || { cat "$T/run.out"; ko "exit 75 del figlio confuso con lock occupato (rc=$RC)"; }
# wrapper che fa exec dello scheduler mentre un titolare tiene il lock: nessuna scorciatoia, saltato
newhome; STUB_SLEEP=2 sh "$TD/backup-scheduled.sh" g > "$T/h3.out" 2>&1 & HP=$!; i=0; until [ -f "$ASSUML_DEPLOY_HOME/stub.count" ] || [ $i -gt 50 ]; do i=$((i+1)); sleep 0.2; done
set +e; BACKUP_LOCK_HELD=$HP sh -c 'exec sh "$0" g' "$TD/backup-scheduled.sh" > "$T/run.out" 2>&1; RC=$?; set -e; wait "$HP" 2>/dev/null || true
[ "$RC" = 0 ] && grep -q SALTATO "$T/run.out" && [ ! -f "$ASSUML_DEPLOY_HOME/overlap" ] && ok "wrapper exec + variabile d'ambiente falsa: il possesso del lock è quello dell'fd, non dell'ambiente (saltato)" || { cat "$T/run.out"; ko "lock aggirato da wrapper exec (rc=$RC)"; }

# ---------- round 25: backup manuale vs scheduler, pubblicazione solo dopo verifica ----------
cp "$D/backup.sh" "$TD/backup-real.sh"; chmod +x "$TD/backup-real.sh"
newhome; FL="$TD/state/g/backup-scheduled.flock"; mkdir -p "$TD/state/g"
perl -e 'use Fcntl qw(:flock); open(my $f,">>",$ARGV[0]) or exit 2; flock($f,LOCK_EX|LOCK_NB) or exit 75; sleep 30' "$FL" & HP=$!; sleep 1
set +e; sh "$TD/backup-real.sh" g > "$T/run.out" 2>&1; RC=$?; set -e; kill "$HP" 2>/dev/null || true; wait "$HP" 2>/dev/null || true
[ "$RC" = 75 ] && grep -q 'già in corso' "$T/run.out" && [ ! -f "$ASSUML_DEPLOY_HOME/backups/g/last_failure.txt" ] && ok "backup manuale mentre un altro backup tiene il lock: exit 75, nessun last_failure (non è un fallimento), nessuna sovrapposizione" || { cat "$T/run.out"; ko "backup manuale sovrapposto (rc=$RC)"; }
newhome; set +e; sh "$TD/backup-real.sh" g > "$T/run.out" 2>&1; RC=$?; set -e
[ "$RC" = 1 ] && grep -q 'non in esecuzione' "$ASSUML_DEPLOY_HOME/backups/g/last_failure.txt" && ok "backup manuale con lock libero ma stack assente: fallimento REGISTRATO (prima: nessuna traccia)" || { cat "$T/run.out"; ko "stack assente non registrato (rc=$RC)"; }
newhome; STUB_LOCK=1 sh "$TD/backup-scheduled.sh" g >/dev/null 2>&1; [ "$(cat "$ASSUML_DEPLOY_HOME/lockrc")" = 0 ] && ok "backup lanciato dallo scheduler: eredita l'fd 9 e il lock_acquire del figlio riesce (possesso verificato per inode)" || ko "il figlio non riconosce il lock ereditato"
newhome; perl -e 'use Fcntl qw(:flock); open(my $f,">>",$ARGV[0]) or exit 2; flock($f,LOCK_EX|LOCK_NB) or exit 75; sleep 30' "$FL" & HP=$!; sleep 1
STUB_LOCK=1 sh "$TD/backup.sh" g >/dev/null 2>&1; kill "$HP" 2>/dev/null || true; wait "$HP" 2>/dev/null || true; [ "$(cat "$ASSUML_DEPLOY_HOME/lockrc")" = 75 ] && ok "stesso backup lanciato a mano con lock occupato da altri: 75" || ko "lock manuale: $(cat "$ASSUML_DEPLOY_HOME/lockrc")"
# pubblicazione: last_backup.json solo per un backup verificato
newhome; STUB_SHA=ok sh "$TD/backup.sh" g >/dev/null 2>&1; GF=$(lastf); BKD="$ASSUML_DEPLOY_HOME/backups/g"
( . "$TD/lib.sh"; D=$TD; publish_backup "$GF" 20261128_000000 false "$BKD" ) && grep -q "$(basename "$GF")" "$BKD/last_backup.json" && ok "publish_backup: backup verificato pubblicato come ultimo ok" || ko "publish_backup rifiuta un backup valido"
cp "$BKD/last_backup.json" "$T/lb.before"; sleep 1
for m in none other wrong; do STUB_SHA=$m sh "$TD/backup.sh" g >/dev/null 2>&1; BF=$(lastf); ( . "$TD/lib.sh"; D=$TD; publish_backup "$BF" 20261128_000001 false "$BKD" ) 2>/dev/null && ko "publish_backup ha pubblicato un backup non verificato ($m)"; cmp -s "$T/lb.before" "$BKD/last_backup.json" && ok "publish_backup: backup con sha256 '$m' NON pubblicato, last_backup.json invariato" || ko "last_backup.json cambiato ($m)"; sleep 1; done
printf 'x' > "$BKD/finto_backup.tar.enc"; chmod 600 "$BKD/finto_backup.tar.enc"; ( . "$TD/lib.sh"; D=$TD; publish_backup "$BKD/finto_backup.tar.enc" 20261128_000002 false "$BKD" ) 2>/dev/null && ko "publish_backup ha pubblicato un file non autentico"; cmp -s "$T/lb.before" "$BKD/last_backup.json" && ok "publish_backup: file non autentico NON pubblicato" || ko "last_backup.json cambiato (file finto)"

# ---------- round 26: permessi di state/<env> e del lock indipendenti dall'umask (QA round25) ----------
mktree "$T/d_perm" x nostate; newhome   # albero di prova MIO senza state/ (primo uso su ambiente nuovo)
cp "$TD/env/g.env" "$T/d_perm/env/g.env"; cp "$D/backup.sh" "$T/d_perm/backup.sh"
( umask 022; sh "$T/d_perm/backup.sh" g >/dev/null 2>&1 ) || true
[ "$(stat -f %Lp "$T/d_perm/state/g")" = 700 ] && [ "$(stat -f %Lp "$T/d_perm/state/g/backup-scheduled.flock")" = 600 ] && ok "backup.sh manuale (umask 022) su ambiente nuovo: state/<env> 700 e lock 600" || ko "permessi con umask 022: state/g=$(stat -f %Lp "$T/d_perm/state/g" 2>&1) lock=$(stat -f %Lp "$T/d_perm/state/g/backup-scheduled.flock" 2>&1)"
chmod 755 "$T/d_perm/state/g"; chmod 644 "$T/d_perm/state/g/backup-scheduled.flock"; ( umask 022; sh "$T/d_perm/backup.sh" g >/dev/null 2>&1 ) || true
[ "$(stat -f %Lp "$T/d_perm/state/g")" = 700 ] && [ "$(stat -f %Lp "$T/d_perm/state/g/backup-scheduled.flock")" = 600 ] && ok "permessi larghi lasciati da versioni precedenti (755/644) riportati a 700/600 al primo uso" || ko "permessi larghi non corretti"
mktree "$T/d_perm2" x nostate; ( umask 022; sh "$T/d_perm2/backup-scheduled.sh" g >/dev/null 2>&1 ) || true
[ "$(stat -f %Lp "$T/d_perm2/state/g")" = 700 ] && [ "$(stat -f %Lp "$T/d_perm2/state/g/backup-scheduled.flock")" = 600 ] && ok "scheduler (umask 022) su ambiente nuovo: state/<env> 700 e lock 600" || ko "permessi scheduler"

# ---------- A06-03 checksum ----------
newhome; for m in ok none other wrong; do
  STUB_SHA=$m sh "$TD/backup.sh" g >/dev/null 2>&1; f=$(lastf); sched --verify "$f"; sleep 1
  if [ "$m" = ok ]; then [ "$RC" = 0 ] && ok "checksum: sha256 valido accettato" || { cat "$T/run.out"; ko "sha256 valido rifiutato"; }
  else [ "$RC" = 4 ] && ok "checksum: sha256 '$m' rifiutato (exit 4)" || { cat "$T/run.out"; ko "checksum '$m' accettato (rc=$RC)"; }; fi
done
STUB_SHA=none sh "$TD/backup.sh" g >/dev/null 2>&1; f=$(lastf); set +e; sh "$TD/restore-test.sh" g "$f" > "$T/rt.out" 2>&1; RC=$?; set -e
[ "$RC" != 0 ] && grep -q 'sha256' "$T/rt.out" && ok "restore-test: backup senza .sha256 rifiutato prima di decifrare" || { cat "$T/rt.out"; ko "restore-test accetta backup senza checksum (rc=$RC)"; }

# ---------- A06-01 staging in RAM ----------
newhome; ( . "$TD/lib.sh"; BACKUP_STAGE_MB=64 stage_open stage-t-1 && printf '%s %s\n' "$STAGE_MP" "$STAGE_DEV" > "$T/stage.txt" && echo SEGRETO-SINTETICO > "$STAGE_MP/s.txt" && : > "$STAGE_MP/A" && : > "$STAGE_MP/a" && ls "$STAGE_MP" > "$T/stage.ls" && stat -f %Lp "$STAGE_MP" > "$T/stage.mode" && mount > "$T/stage.mnt" ) || ko "stage_open non riuscito"
read -r MP DEV < "$T/stage.txt"
grep -q "^$DEV on " "$T/stage.mnt" && [ "$(cat "$T/stage.mode")" = 700 ] && [ "$(wc -l < "$T/stage.ls" | tr -d ' ')" = 3 ] && ok "stage: volume RAM montato, permessi 700, case-sensitive (A e a distinti)" || ko "stage: montaggio/permessi/case"
( . "$TD/lib.sh"; STAGE_MP=$MP; STAGE_DEV=$DEV; stage_close ) ; mount | grep -q "^$DEV on " && ko "stage: ancora montato dopo stage_close" || ok "stage_close: smontato"
[ ! -e "$DEV" ] && ok "stage_close: dispositivo RAM rilasciato" || ko "dispositivo RAM ancora presente ($DEV)"
grep -rl SEGRETO-SINTETICO "$ASSUML_DEPLOY_HOME" >/dev/null 2>&1 && ko "stage: dati in chiaro rimasti su disco" || ok "stage: stringa sintetica non ritrovata nel DEPLOY_HOME dopo stage_close (nessuna cartella in chiaro creata; swap/ibernazione non verificabili qui)"
( . "$TD/lib.sh"; BACKUP_STAGE_MB=abc stage_open stage-t-2 ) >/dev/null 2>&1 && ko "stage: BACKUP_STAGE_MB non numerico accettato" || ok "stage: BACKUP_STAGE_MB non valido rifiutato (fail-closed, nessun ripiego su disco)"

# dischi RAM orfani: segnalati (parser su percorsi con spazi, pid riusato), mai smontati; altro DEPLOY_HOME ignorato
mkst() { # <nome> -> "mp dev" in $T/st.<n>   (stage_open con nome arbitrario; creato dal test, chiuso dal test)
  ( . "$TD/lib.sh"; BACKUP_STAGE_MB=64 stage_open "$1" && printf '%s\t%s\n' "$STAGE_MP" "$STAGE_DEV" > "$T/st.$2" ) || ko "stage di prova $1"; }
orphs() { ( . "$TD/lib.sh"; LC_ALL=it_IT.UTF-8 stage_orphans_report ); }   # locale NON inglese: il parser deve forzare LC_ALL=C
newhome; printf '#!/bin/sh\nsleep 40\n' > "$T/restore-dummy.sh"; sh "$T/restore-dummy.sh" & RP=$!; sleep 40 & SL=$!; sleep 3; NOWT=$(date +%Y%m%d_%H%M%S)
mkst "stage-backup-g-20200101_000000-99999999" 1; mkst "stage-restore-g-$NOWT-$RP" 2; mkst "stage-restore-g-20200101_000000-$RP" 3; mkst "stage-backup-g-$NOWT-$SL" 4; mkst "stage-qualunque" 5
orphs > "$T/orph.out"; mt() { _p=$(cut -f1 "$T/st.$1"); printf '%s/%s\n' "$(cd "$(dirname "$_p")" && pwd -P)" "$(basename "$_p")"; }   # percorso normalizzato come lo stampa mount
grep -qF "$(mt 1)" "$T/orph.out" && grep -q "processo 99999999 assente" "$T/orph.out" && ok "orfani: pid inesistente segnalato" || { cat "$T/orph.out"; ko "orfano con pid assente non segnalato"; }
! grep -qF "$(mt 2)" "$T/orph.out" && ok "orfani: processo restore vivo, nato prima del disco = NON orfano" || { cat "$T/orph.out"; ko "falso orfano (processo vivo legittimo)"; }
grep -qF "$(mt 3)" "$T/orph.out" && grep -q "riusato (processo nato dopo" "$T/orph.out" && ok "orfani: pid riusato (processo nato dopo la creazione del disco) segnalato" || { cat "$T/orph.out"; ko "pid riusato non riconosciuto"; }
grep -qF "$(mt 4)" "$T/orph.out" && grep -q "riusato da un altro comando" "$T/orph.out" && ok "orfani: pid vivo ma comando non backup/restore segnalato" || { cat "$T/orph.out"; ko "pid con altro comando non segnalato"; }
grep -qF "$(mt 5)" "$T/orph.out" && grep -q "nome non conforme" "$T/orph.out" && ok "orfani: nome non conforme = non verificabile = segnalato" || { cat "$T/orph.out"; ko "nome non conforme non segnalato"; }
for n in 1 2 3 4 5; do mount | grep -qF "$(mt $n)" || ko "il report ha smontato il disco $n"; done; ok "orfani: il report non smonta nulla"
HS="$T/home sp ace"; mkdir -p "$HS"; ( ASSUML_DEPLOY_HOME="$HS"; export ASSUML_DEPLOY_HOME; . "$TD/lib.sh"; BACKUP_STAGE_MB=64 stage_open "stage-backup-g-20200101_000000-99999998" && printf '%s\t%s\n' "$STAGE_MP" "$STAGE_DEV" > "$T/st.6"; stage_orphans_report > "$T/orph2.out" )
grep -qF "$(mt 6)" "$T/orph2.out" && ok "orfani: percorso con spazi analizzato correttamente" || { cat "$T/orph2.out"; ko "percorso con spazi non gestito"; }
newhome; [ -z "$(orphs)" ] && ok "orfani: i dischi RAM di un altro DEPLOY_HOME non vengono guardati" || ko "report guarda altri DEPLOY_HOME"
for n in 1 2 3 4 5 6; do M=$(cut -f1 "$T/st.$n"); V=$(cut -f2 "$T/st.$n"); ( . "$TD/lib.sh"; STAGE_MP=$M; STAGE_DEV=$V; stage_close ); done; kill "$RP" "$SL" 2>/dev/null || true
[ -z "$(mount | grep assuml-stage)" ] && ok "dischi RAM di prova rilasciati dal test (solo i propri)" || ko "dischi RAM di prova rimasti"

# ---------- A06-02 monitor attivo ----------
mon() { set +e; NOTIFY_RC=${1:-0} BACKUP_NOTIFY_CMD='printf "%s\n" "$ALERT_MSG" >> "$ASSUML_DEPLOY_HOME/notify.log"; exit ${NOTIFY_RC:-0}' sh "$TD/backup-monitor.sh" g > "$T/mon.out" 2>&1; RC=$?; set -e; }
newhome; BKD="$ASSUML_DEPLOY_HOME/backups/g"; mkdir -p "$BKD"; ST="$TD/state/g/backup-alert.state"
mon; [ "$RC" = 1 ] && grep -q 'ASSENTE' "$ASSUML_DEPLOY_HOME/notify.log" && grep -q '^state=ALERT' "$ST" && ok "monitor: backup ASSENTE = notifica consegnata (exit 1, state=ALERT)" || { cat "$T/mon.out"; ko "monitor: assenza non segnalata (rc=$RC)"; }
n1=$(wc -l < "$ASSUML_DEPLOY_HOME/notify.log" | tr -d ' '); mon
[ "$RC" = 1 ] && [ "$(wc -l < "$ASSUML_DEPLOY_HOME/notify.log" | tr -d ' ')" = "$n1" ] && ok "monitor: allarme già consegnato non ripetuto entro BACKUP_ALERT_REPEAT_MIN" || ko "monitor: notifica ripetuta a ogni giro"
printf '{"file":"x","time":"%s","offsite":false}\n' "$(date +%Y%m%d_%H%M%S)" > "$BKD/last_backup.json"; mon
[ "$RC" = 0 ] && grep -q '^state=OK' "$ST" && ok "monitor: backup recente = nessun allarme, state=OK (exit 0)" || { cat "$T/mon.out"; ko "monitor: falso allarme (rc=$RC)"; }
printf '{"file":"x","time":"20200101_000000","offsite":false}\n' > "$BKD/last_backup.json"; mon
[ "$RC" = 1 ] && tail -1 "$ASSUML_DEPLOY_HOME/notify.log" | grep -q 'OBSOLETO' && ok "monitor: backup OBSOLETO = notifica (dopo il ritorno a OK l'allarme riparte subito)" || { cat "$T/mon.out"; ko "monitor: obsoleto non segnalato (rc=$RC)"; }
printf '{"file":"x","time":"%s","offsite":false}\n' "$(date +%Y%m%d_%H%M%S)" > "$BKD/last_backup.json"; mon; sleep 1
printf 'time=%s\nrc=1\nreason=prova\n' "$(date +%Y%m%d_%H%M%S)" > "$BKD/last_failure.txt"; mon
[ "$RC" = 1 ] && tail -1 "$ASSUML_DEPLOY_HOME/notify.log" | grep -q 'FALLITO' && ok "monitor: ultimo tentativo FALLITO = notifica" || { cat "$T/mon.out"; ko "monitor: fallimento non segnalato (rc=$RC)"; }
newhome; mkdir -p "$ASSUML_DEPLOY_HOME/backups/g"; printf 'state=OK\nnotified=0\nsince=0\n' > "$ST"; mon 1
[ "$RC" = 3 ] && grep -q '^state=UNDELIVERED' "$ST" && ok "monitor: notifica NON consegnata (comando in errore) = exit 3, state=UNDELIVERED" || { cat "$T/mon.out"; ko "monitor: mancata consegna non rilevata (rc=$RC)"; }
mon; [ "$RC" = 1 ] && grep -q '^state=ALERT' "$ST" && [ "$(wc -l < "$ASSUML_DEPLOY_HOME/notify.log" | tr -d ' ')" = 2 ] && ok "monitor: dopo mancata consegna riprova al giro successivo e registra la consegna" || { cat "$T/mon.out"; ko "monitor: nessun nuovo tentativo dopo mancata consegna"; }
BKD="$ASSUML_DEPLOY_HOME/backups/g"; mkdir -p "$BKD"; printf '{"file":"x","time":"%s","offsite":false}\n' "$(date +%Y%m%d_%H%M%S)" > "$BKD/last_backup.json"; printf 'state=OK\nnotified=0\nsince=0\n' > "$ST"; : > "$ASSUML_DEPLOY_HOME/notify.log"
printf 'time=19990101_000000\nrc=1\nreason=vecchio\n' > "$BKD/last_failure.txt"
mkst "stage-backup-g-20200101_000000-99999997" 7; mon; M7=$(cut -f1 "$T/st.7"); V7=$(cut -f2 "$T/st.7")
[ "$RC" = 1 ] && grep -q 'disco RAM orfano' "$ASSUML_DEPLOY_HOME/notify.log" && mount | grep -q "^$V7 on " && ok "monitor: disco RAM orfano = notifica (backup sano), disco NON smontato" || { cat "$T/mon.out"; ko "monitor non notifica il disco RAM orfano (rc=$RC)"; }
( . "$TD/lib.sh"; STAGE_MP=$M7; STAGE_DEV=$V7; stage_close ); mon; [ "$RC" = 0 ] && ok "monitor: orfano rilasciato dal test, ritorno a OK" || { cat "$T/mon.out"; ko "monitor non torna OK (rc=$RC)"; }
( . "$TD/lib.sh"; [ "$(alert_cause 'ATTENZIONE backup: OBSOLETO (ultimo ok 20200101_000000, 40 h fa > soglia 36 h)')" = "$(alert_cause 'ATTENZIONE backup: OBSOLETO (ultimo ok 20200101_000000, 41 h fa > soglia 36 h)')" ] && [ "$(alert_cause 'ATTENZIONE backup: OBSOLETO (ultimo ok 20200101_000000, 40 h fa > soglia 36 h)')" != "$(alert_cause 'ATTENZIONE backup: ASSENTE (x)')" ] ) && ok "causa dell'allarme: stesso hash al passare delle ore, hash diverso per causa diversa" || ko "alert_cause"
newhome; BKD="$ASSUML_DEPLOY_HOME/backups/g"; mkdir -p "$BKD"; printf 'state=OK\nnotified=0\nsince=0\n' > "$ST"; printf '{"file":"x","time":"20200101_000000","offsite":false}\n' > "$BKD/last_backup.json"; mon; n1=$(wc -l < "$ASSUML_DEPLOY_HOME/notify.log" | tr -d ' ')
mon; n2=$(wc -l < "$ASSUML_DEPLOY_HOME/notify.log" | tr -d ' ')
printf 'time=%s\nrc=1\nreason=prova diversa\n' "$(date +%Y%m%d_%H%M%S)" > "$BKD/last_failure.txt"; mon; n3=$(wc -l < "$ASSUML_DEPLOY_HOME/notify.log" | tr -d ' ')
mon; n4=$(wc -l < "$ASSUML_DEPLOY_HOME/notify.log" | tr -d ' ')
[ "$n1" = 1 ] && [ "$n2" = 1 ] && [ "$n3" = 2 ] && [ "$n4" = 2 ] && tail -1 "$ASSUML_DEPLOY_HOME/notify.log" | grep -q FALLITO && ok "monitor: stessa causa non ripetuta; una causa DIVERSA (da OBSOLETO a FALLITO) è notificata subito, senza attendere BACKUP_ALERT_REPEAT_MIN" || ko "dedup per causa: notifiche $n1/$n2/$n3/$n4"
( . "$TD/lib.sh"; monitor_report g ) | grep -q 'ultimo controllo' && ok "monitor: battito registrato e mostrato (monitor_report)" || ko "monitor: battito assente"
echo 1 > "$TD/state/g/backup-monitor.last"; ( . "$TD/lib.sh"; monitor_report g ) | grep -q 'ATTENZIONE monitor backup: NON ATTIVO' && ok "monitor: battito vecchio (Mac spento/sleep o agente morto) = ATTENZIONE NON ATTIVO" || ko "monitor: battito vecchio non segnalato"
rm -f "$TD/state/g/backup-monitor.last"; ( . "$TD/lib.sh"; monitor_report g ) | grep -q 'ATTENZIONE monitor backup: NON ATTIVO' && ok "monitor: nessun battito = NON ATTIVO" || ko "monitor: assenza battito non segnalata"

# ---------- A06-03 uninstall (agenti launchd reali, etichetta unica) ----------
GN=gtb$(openssl rand -hex 3); cp "$TD/env/g.env" "$TD/env/$GN.env"; A="$HOME/Library/LaunchAgents"; L="ch.assuml.$GN"
trap 'LAUNCHD_ONLY="backup monitor logrotate" sh "$TD/launchd.sh" uninstall "$GN" >/dev/null 2>&1' EXIT   # un KO a metà non lascia agenti di prova caricati (trovato nel giro RED sul vecchio albero)
loaded() { launchctl print "gui/$(id -u)/$1" >/dev/null 2>&1; }
BACKUP_AGENT=1 LAUNCHD_ONLY="backup monitor" sh "$TD/launchd.sh" install "$GN" >/dev/null 2>&1 || ko "install backup+monitor"
loaded "$L.backup" && loaded "$L.monitor" && ok "install: agenti backup e monitor caricati" || ko "agenti non caricati"
[ "$(plutil -extract StartInterval raw "$A/$L.monitor.plist")" = 1800 ] && [ "$(plutil -extract RunAtLoad raw "$A/$L.monitor.plist")" = true ] && ok "monitor: controllo ogni 30 min e a ogni login/avvio (RunAtLoad)" || ko "plist monitor"
# round 27: gli script lanciati DIRETTAMENTE da launchd devono essere eseguibili (nel repo reale e nell'albero di prova); un monitor non eseguibile = install rifiutato
[ -x "$D/backup-scheduled.sh" ] && [ -x "$D/backup-monitor.sh" ] && ok "backup-scheduled.sh e backup-monitor.sh del repo sono eseguibili (lanciati direttamente da launchd)" || ko "script del repo non eseguibili: launchd uscirebbe con 78"
mktree "$T/d_noexec"; cp "$TD/launchd.sh" "$T/d_noexec/"; cp "$TD/env/g.env" "$T/d_noexec/env/$GN.env"; chmod -x "$T/d_noexec/backup-monitor.sh"
set +e; BACKUP_AGENT=1 LAUNCHD_ONLY="logrotate backup monitor" sh "$T/d_noexec/launchd.sh" install "$GN" > "$T/lp.out" 2>&1; RC=$?; set -e
[ "$RC" = 2 ] && grep -q 'non è eseguibile' "$T/lp.out" && ok "launchd install: monitor non eseguibile rifiutato PRIMA di installare (exit 2)" || { cat "$T/lp.out"; ko "install con monitor non eseguibile (rc=$RC)"; }
NP0=$(ls "$A" | grep -c "^$L\.[a-z]*\.plist$"); for kv in BACKUP_KEEP=08 BACKUP_MIN_FREE_GB=abc BACKUP_STAGE_MB=63 BACKUP_VERIFY_RESTORE=2 BACKUP_MAX_AGE_HOURS=0 BACKUP_ALERT_REPEAT_MIN=08 BACKUP_HOUR=24 BACKUP_MINUTE=60; do
  set +e; env "$kv" BACKUP_AGENT=1 LAUNCHD_ONLY="logrotate backup monitor" sh "$TD/launchd.sh" install "$GN" > "$T/lp.out" 2>&1; RC=$?; set -e
  [ "$(ls "$A" | grep -c "^$L\.[a-z]*\.plist$")" = "$NP0" ] && ! loaded "$L.logrotate" || ko "F4: installazione PARZIALE con $kv (agenti rimasti)"
  [ "$RC" = 2 ] && grep -q "${kv%%=*}" "$T/lp.out" && ok "launchd install: $kv rifiutato (exit 2, stesse regole dello scheduler)" || { cat "$T/lp.out"; ko "launchd install accetta $kv (rc=$RC)"; }
done
echo "precedente" > "$A/$L.backup.plist.removed"
set +e; env -u BACKUP_AGENT sh "$TD/launchd.sh" uninstall "$GN" > "$T/un.out" 2>&1; RC=$?; set -e
[ "$RC" = 0 ] && ! loaded "$L.backup" && ! loaded "$L.monitor" && [ ! -f "$A/$L.backup.plist" ] && [ ! -f "$A/$L.monitor.plist" ] && ok "uninstall senza BACKUP_AGENT: rimossi anche backup e monitor (exit 0)" || { cat "$T/un.out"; ko "uninstall incompleto (rc=$RC)"; }
[ "$(cat "$A/$L.backup.plist.removed")" = precedente ] && ls "$A" | grep -q "^$L.backup.plist.removed\." && ok "uninstall: il .removed precedente NON è sovrascritto (nuovo con suffisso orario)" || ko "uninstall: .removed precedente perso"
set +e; env -u BACKUP_AGENT sh "$TD/launchd.sh" uninstall "$GN" > "$T/un2.out" 2>&1; RC=$?; set -e
[ "$RC" = 0 ] && ok "uninstall ripetuto (nulla da rimuovere): exit 0" || { cat "$T/un2.out"; ko "uninstall ripetuto fallisce (rc=$RC)"; }
echo "GUARD: tutti i test OK (dati sintetici, agente launchd unico $GN rimosso; lavoro in $T)"
