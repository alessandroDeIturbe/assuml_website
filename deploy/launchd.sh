#!/bin/sh
# Agenti launchd utente (nessun root, nessuna esposizione). Uso: deploy/launchd.sh install|uninstall <env>
# KeepAlive solo su uscita anomala: kill/crash => riavvio; stop pulito (exit 0) => resta fermo.
# Agenti: logrotate (ogni giorno 04:15: `bg.sh logrotate`, copytruncate dei *.log di state oltre BG_LOG_MAX_MB, launchd-*.log compresi), stack (Colima se fermo e non gestito da brew services + compose up + attesa), proxy, blue, green (attendono DB/storage).
# Limite: gli agenti utente partono al LOGIN (con FileVault dopo un riavvio serve accesso utente). Riavvio fisico NON provato.
set -eu
[ "${1:-}" != install ] || case "${TRUST_CF:-}" in 0|1) ;; *) echo "ERRORE: imposta TRUST_CF=0|1 (1 solo dietro Cloudflare come unico ingresso; 0 = nessun IP client fidato, tetto solo per email)" >&2; exit 2;; esac
# intervalli ammessi per i parametri passati agli agenti: gli STESSI di backup-scheduled.sh/backup-monitor.sh (param_ok in lib.sh)
pr() { case "$1" in BACKUP_MIN_FREE_GB) echo "0 1000000";; BACKUP_KEEP) echo "1 100000";; BACKUP_STAGE_MB) echo "64 65536";; BACKUP_VERIFY_RESTORE) echo "0 1";; BACKUP_MAX_AGE_HOURS) echo "1 876000";; BACKUP_ALERT_REPEAT_MIN) echo "1 10080";; esac; }
CMD=$1; ENVN=$2; . "$(dirname "$0")/lib.sh"; check_envname "$ENVN"; A="$HOME/Library/LaunchAgents"; [ "$CMD" = list ] || mkdir -p "$A" "$D/state/$ENVN"
AGENTS="stack proxy blue green logrotate"; ALL="$AGENTS backup monitor"
# l'agente `backup` (backup pianificato SOLO MAC, deploy/backup-scheduled.sh) è OPT-IN: non fa parte dell'insieme di default; si abilita con BACKUP_AGENT=1 (o LAUNCHD_ONLY=backup).
# A06-02: con BACKUP_AGENT=1 si installa ANCHE `monitor` (allarme attivo, ogni 30 min e a ogni login/avvio): un backup pianificato senza monitor è un processo senza supervisione.
[ "${BACKUP_AGENT:-}" != 1 ] || AGENTS="$AGENTS backup monitor"
if [ "${LAUNCHD_ONLY+set}" = set ]; then   # solo test: sottoinsieme esplicito, mai silenzioso (anche vuoto = errore), nomi sconosciuti rifiutati
  [ -n "$LAUNCHD_ONLY" ] || { echo "ERRORE: LAUNCHD_ONLY è impostata ma vuota (agenti validi: $ALL)" >&2; exit 2; }
  for a in $LAUNCHD_ONLY; do case " $ALL " in *" $a "*) ;; *) echo "ERRORE: LAUNCHD_ONLY: agente sconosciuto '$a' (validi: $ALL)" >&2; exit 2;; esac; done
  echo "ATTENZIONE: LAUNCHD_ONLY=$LAUNCHD_ONLY: $CMD solo di questi agenti (NON l'insieme completo: $AGENTS)" >&2; AGENTS=$LAUNCHD_ONLY
fi
[ "$CMD" != list ] || { for w in $AGENTS; do echo "$w"; done; exit 0; }
[ "$CMD" != uninstall ] || [ "${LAUNCHD_ONLY+set}" = set ] || AGENTS=$ALL   # A06-03: prima un uninstall senza BACKUP_AGENT=1 lasciava caricato l'agente backup
UNRC=0   # list <env>: sola lettura, stampa gli agenti che install/uninstall tratterebbe
# F4: TUTTI i parametri validati PRIMA di installare il primo agente (un valore non valido scoperto a metà lasciava un'installazione parziale)
if [ "$CMD" = install ]; then
  for w in $AGENTS; do
    case $w in
      backup) _vars="BACKUP_MIN_FREE_GB BACKUP_KEEP BACKUP_VERIFY_RESTORE BACKUP_STAGE_MB"
        case "${BACKUP_HOUR:-3}" in [0-9]|1[0-9]|2[0-3]) ;; *) echo "ERRORE: BACKUP_HOUR deve essere 0-23" >&2; exit 2;; esac
        case "${BACKUP_MINUTE:-30}" in [0-9]|[1-5][0-9]) ;; *) echo "ERRORE: BACKUP_MINUTE deve essere 0-59" >&2; exit 2;; esac;;
      monitor) _vars="BACKUP_MAX_AGE_HOURS BACKUP_ALERT_REPEAT_MIN";;
      *) _vars=;;
    esac
    # il plist lancia lo script DIRETTAMENTE: senza bit di esecuzione launchd esce con 78 e l'agente non parte mai (trovato installando davvero `loc`)
    case $w in backup) _px="$D/backup-scheduled.sh";; monitor) _px="$D/backup-monitor.sh";; *) _px=;; esac
    [ -z "$_px" ] || [ -x "$_px" ] || { echo "ERRORE: $_px non è eseguibile (chmod +x): nessun agente installato" >&2; exit 2; }
    for v in $_vars; do m=$(param_ok "$v" $(pr "$v")) || { echo "ERRORE: $m (nessun agente installato)" >&2; exit 2; }; done
  done
fi
for w in $AGENTS; do
  L=ch.assuml.$ENVN.$w; F="$A/$L.plist"
  case $CMD in
    install) if [ "$w" = logrotate ]; then PA="<string>$D/bg.sh</string><string>logrotate</string>"; EV="<key>BG_ENV</key><string>$ENVN</string>"; SCHED='<key>StartCalendarInterval</key><dict><key>Hour</key><integer>4</integer><key>Minute</key><integer>15</integer></dict>'; KA=''; RL='<key>RunAtLoad</key><false/>'
      elif [ "$w" = backup ]; then   # backup pianificato SOLO MAC: ogni giorno alle BACKUP_HOUR:BACKUP_MINUTE (default 03:30); nessun RunAtLoad/KeepAlive; parametri solo numerici
        BH=${BACKUP_HOUR:-3}; BM=${BACKUP_MINUTE:-30}
        case "$BH" in [0-9]|1[0-9]|2[0-3]) ;; *) echo "ERRORE: BACKUP_HOUR deve essere 0-23" >&2; exit 2;; esac
        case "$BM" in [0-9]|[1-5][0-9]) ;; *) echo "ERRORE: BACKUP_MINUTE deve essere 0-59" >&2; exit 2;; esac
        EV=''; for v in BACKUP_MIN_FREE_GB BACKUP_KEEP BACKUP_VERIFY_RESTORE BACKUP_STAGE_MB; do eval "val=\${$v:-}"; [ -z "$val" ] && continue; m=$(param_ok "$v" $(pr "$v")) || { echo "ERRORE: $m" >&2; exit 2; }; EV="$EV<key>$v</key><string>$val</string>"; done
        PA="<string>$D/backup-scheduled.sh</string><string>$ENVN</string>"; SCHED="<key>StartCalendarInterval</key><dict><key>Hour</key><integer>$BH</integer><key>Minute</key><integer>$BM</integer></dict>"; KA=''; RL='<key>RunAtLoad</key><false/>'
      elif [ "$w" = monitor ]; then   # monitor ATTIVO del backup (backup-monitor.sh): ogni 1800 s + a ogni login/avvio (RunAtLoad: scopre un backup saltato mentre il Mac era spento)
        EV=''; for v in BACKUP_MAX_AGE_HOURS BACKUP_ALERT_REPEAT_MIN; do eval "val=\${$v:-}"; [ -z "$val" ] && continue; m=$(param_ok "$v" $(pr "$v")) || { echo "ERRORE: $m" >&2; exit 2; }; EV="$EV<key>$v</key><string>$val</string>"; done
        PA="<string>$D/backup-monitor.sh</string><string>$ENVN</string>"; SCHED='<key>StartInterval</key><integer>1800</integer>'; KA=''; RL='<key>RunAtLoad</key><true/>'
      else PA="<string>$D/launch-slot.sh</string><string>$ENVN</string><string>$w</string>"; EV=''; SCHED=''; KA='<key>KeepAlive</key><dict><key>SuccessfulExit</key><false/></dict>'; RL='<key>RunAtLoad</key><true/>'; fi
      cat > "$F" <<P
<?xml version="1.0" encoding="UTF-8"?><!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>Label</key><string>$L</string>
<key>ProgramArguments</key><array>$PA</array>
<key>EnvironmentVariables</key><dict><key>PATH</key><string>$NODE_DIR:/usr/bin:/bin:/usr/sbin:/sbin:/opt/homebrew/bin</string><key>HOME</key><string>$HOME</string><key>ASSUML_DEPLOY_HOME</key><string>$DEPLOY_HOME</string><key>TRUST_CF</key><string>${TRUST_CF:-}</string>$EV</dict>
$RL
$KA
$SCHED
<key>ThrottleInterval</key><integer>5</integer>
<key>StandardOutPath</key><string>$D/state/$ENVN/launchd-$w.log</string>
<key>StandardErrorPath</key><string>$D/state/$ENVN/launchd-$w.log</string>
</dict></plist>
P
      # log di launchd creato PRIMA dell'agente a 600 (altrimenti launchd lo crea 644 e resta leggibile fino alla prima rotazione); launchd apre in append, il modo resta
      chmod 700 "$D/state/$ENVN"; ( umask 077; touch "$D/state/$ENVN/launchd-$w.log" ); chmod 600 "$D/state/$ENVN/launchd-$w.log"
      launchctl bootout "gui/$(id -u)/$L" 2>/dev/null || true; launchctl bootstrap "gui/$(id -u)" "$F"; echo "installato $L" ;;
    uninstall) # A06-03: il .removed precedente non si sovrascrive (suffisso orario); si verifica che l'agente non sia più caricato; agente assente = non è un errore
      launchctl bootout "gui/$(id -u)/$L" 2>/dev/null || true
      i=0; while launchctl print "gui/$(id -u)/$L" >/dev/null 2>&1 && [ $i -lt 20 ]; do i=$((i+1)); sleep 0.5; done   # bootout di un job in esecuzione scarica in modo asincrono: attesa max 10 s
      if launchctl print "gui/$(id -u)/$L" >/dev/null 2>&1; then echo "ERRORE: $L ancora caricato dopo bootout" >&2; UNRC=1; continue; fi
      if [ -f "$F" ]; then mv "$F" "$F.removed.$(date +%Y%m%d_%H%M%S)_$$" && echo "rimosso $L"; else echo "assente $L"; fi ;;
  esac
done
exit $UNRC
