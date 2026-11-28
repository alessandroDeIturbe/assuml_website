#!/bin/sh
# Backup pianificato SOLO MAC (nessuna copia remota, per scelta dell'utente) con verifica. Uso: backup-scheduled.sh <env> [--verify <file.enc>]
# Passi: lock (flock) -> guardia spazio (BACKUP_MIN_FREE_GB, default 5) -> backup.sh (fail-closed, nessun override) -> verifica (permessi 600, sha256, autenticità GCM via `seal.mjs chk`,
# nessun testo in chiaro scritto) -> [BACKUP_VERIFY_RESTORE=1: restore-test.sh] -> riepilogo retention (SOLO segnalata: nessuna cancellazione).
# Esiti: 0 ok/saltato (già in corso); 3 spazio insufficiente; 4 verifica fallita; altro = rc di backup.sh/restore-test.sh. Ogni fallimento scrive <backups>/last_failure.txt (visibile in `bg.sh status`).
# Limiti: solo Mac (perdere il Mac = perdere dati e backup); la chiave deploy/env/backup.key sta sullo stesso disco; BACKUP_KEEP (default 14) è solo un avviso; il restore completo NON è eseguito a ogni giro
# (BACKUP_VERIFY_RESTORE=1 lo abilita: crea ogni volta DB/bucket di restore). A06-01: il materiale in chiaro sta in un disco RAM (nessuna nuova cartella in chiaro persistente creata dallo script; non è una garanzia di assenza di tracce, vedi lib.sh stage_open); i residui PRECEDENTI in work/ restano e sono segnalati.
# A06-03: lock flock del sistema, .sha256 obbligatorio, parametri numerici validati. A06-01: la RAM RIDUCE i residui ma swap/ibernazione/FileVault Off possono lasciare tracce (vedi lib.sh stage_open).
set -eu
. "$(dirname "$0")/lib.sh"; load_env "${1:?uso: backup-scheduled.sh <env> [--verify <file.enc>]}"
unset BACKUP_REMOTE REQUIRE_OFFSITE ALLOW_DANGLING   # solo Mac, mai override dei controlli di coerenza
S="$D/state/$ENVN"; BK="$DEPLOY_HOME/backups/$ENVN"; mkdir -p "$S" "$BK"; chmod 700 "$S" "$BK"
LOG="$S/backup-scheduled.log"; ( umask 077; touch "$LOG" ); chmod 600 "$LOG"
say() { printf '%s %s\n' "$(date '+%Y-%m-%d %H:%M:%S %Z')" "$*" | tee -a "$LOG"; }
fail() { rc=$1; shift; say "FALLITO rc=$rc: $*"; printf 'time=%s\nrc=%s\nreason=%s\n' "$(date +%Y%m%d_%H%M%S)" "$rc" "$*" > "$BK/last_failure.txt"; exit "$rc"; }
verify() { backup_verify "$1"; }   # <file>: motivo e ritorno 4 se non valido; non scrive alcun file (lib.sh)
if [ "${2:-}" = --verify ]; then
  if m=$(verify "${3:?uso: --verify <file.enc>}"); then say "verifica OK: $3"; exit 0; else say "verifica FALLITA: $m ($3)"; exit 4; fi
fi
# A06-03 input: ogni parametro numerico validato PRIMA di qualsiasi uso, con le stesse regole di launchd.sh/monitor (param_ok: niente zeri iniziali, es. BACKUP_KEEP=08); non valido = exit 2 con motivo in last_failure.txt
chk() { m=$(param_ok "$1" "$2" "$3") || fail 2 "$m"; }
chk BACKUP_MIN_FREE_GB 0 1000000; chk BACKUP_KEEP 1 100000; chk BACKUP_STAGE_MB 64 65536; chk BACKUP_VERIFY_RESTORE 0 1
# A06-03 lock del SISTEMA (flock su fd 9 della shell, lib.sh lock_acquire): nessun re-exec, nessuna variabile d'ambiente da cui fidarsi; il kernel lo rilascia alla morte dell'ultimo processo che tiene l'fd
set +e; lock_acquire "$(backup_lock_file "$ENVN")"; rc=$?; set -e
case "$rc" in 0) ;; 75) say "SALTATO: backup già in corso (lock $S/backup-scheduled.flock occupato)"; exit 0;; *) fail 6 "lock non acquisibile (rc=$rc: 2 file non apribile, 3 errore flock, 127 perl assente): backup NON eseguito";; esac
FREE=$(df -k "$DEPLOY_HOME" | awk 'NR==2{printf "%d", $4/1048576}'); MIN=${BACKUP_MIN_FREE_GB:-5}
[ "$FREE" -ge "$MIN" ] || fail 3 "spazio libero ${FREE} GB < minimo ${MIN} GB: backup NON eseguito"
say "avvio backup di $ENVN (solo Mac, nessuna copia remota)"
TMP=$(mktemp -t backup-scheduled)
set +e; sh "$D/backup.sh" "$ENVN" > "$TMP" 2>&1; rc=$?; set -e
sed 's/^/    | /' "$TMP" >> "$LOG"
[ "$rc" = 0 ] || fail "$rc" "backup.sh fallito (dettagli nel log $LOG)"
F=$(sed -n 's/^backup: \(.*_backup\.tar\.enc\) (.*/\1/p' "$TMP" | head -1)
[ -n "$F" ] || fail 4 "percorso del backup non riconosciuto nell'output di backup.sh"
if m=$(verify "$F"); then :; else fail 4 "verifica del backup fallita: $m ($F)"; fi
if [ "${BACKUP_VERIFY_RESTORE:-0}" = 1 ]; then
  sh "$D/restore-test.sh" "$ENVN" "$F" >> "$LOG" 2>&1 || fail 5 "restore di prova fallito (dettagli nel log)"
fi
N=$(find "$BK" -maxdepth 1 -name '*_backup.tar.enc' | wc -l | tr -d ' '); SZ=; if _o=$(du -sk "$BK" 2>/dev/null); then SZ=${_o%%[!0-9]*}; fi   # round19: du parziale con exit != 0 = misura non disponibile
case "$SZ" in ''|*[!0-9]*|0?*|?????????????*) SZMSG="dimensione NON misurabile (du fallito)";; *) SZMSG="${SZ} KB";; esac   # round18: misura mancante dichiarata, mai fatale dopo il successo del backup
say "OK: $F verificato (sha256 + GCM); backup presenti: $N ($SZMSG in $BK); copia remota: NESSUNA (solo Mac)"
[ "$N" -le "${BACKUP_KEEP:-14}" ] || say "AVVISO retention: $N backup > BACKUP_KEEP=${BACKUP_KEEP:-14}: nessuna cancellazione automatica, rimuovere a mano i più vecchi"
date +%Y%m%d_%H%M%S > "$S/backup-scheduled.last-ok"
# R17-1: backup.sh lascia in work/ dump e file in chiaro (mai cancellati): quantità, dimensione, permessi e rischio nel log a ogni giro (soglia BACKUP_WORK_WARN_DIRS, default 3)
rep=$(plaintext_work_report "$ENVN") || rep="ATTENZIONE dati in chiaro: rapporto NON eseguibile (errore interno di plaintext_work_report): controllare a mano $DEPLOY_HOME/work"
printf '%s\n' "$rep" | while IFS= read -r l; do say "$l"; done
printf '%s\n' "$(stage_orphans_report)" | while IFS= read -r l; do [ -z "$l" ] || say "$l"; done   # dischi RAM orfani (sola lettura)
