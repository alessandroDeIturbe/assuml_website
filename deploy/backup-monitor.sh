#!/bin/sh
# A06-02: monitor ATTIVO del backup (agente launchd `monitor`, ogni 30 min e a ogni login/avvio). Uso: backup-monitor.sh <env>
# Segnala backup ASSENTE / OBSOLETO / data futura / ultimo tentativo FALLITO (stessa logica di `bg.sh status`, lib.sh backup_health) con una notifica macOS e ne registra la CONSEGNA.
# Esiti: 0 sano; 1 allarme (notifica consegnata o già notificata entro BACKUP_ALERT_REPEAT_MIN, default 360); 3 allarme NON consegnato (il comando di notifica è fallito: riprova al giro successivo).
# Stato: state/<env>/backup-alert.state (state=OK|ALERT|UNDELIVERED, notified=<epoch>, cause=<hash della causa>), battito state/<env>/backup-monitor.last (letto da `bg.sh status`), log backup-monitor.log (600).
# LIMITI (dichiarati): è una notifica LOCALE sullo stesso Mac del backup. Mac spento = nessun monitor e nessun backup; in sleep launchd non esegue nulla e al risveglio lancia l'intervallo mancato (il controllo di età
# scopre il backup saltato), ma nessuno è avvisato DURANTE lo sleep. Exit 0 del comando di notifica NON prova che l'utente l'abbia vista (permessi Notifiche di macOS): per questo restano state=ALERT e `bg.sh status`.
# Un monitor esterno (dead-man's switch su un altro host) NON è configurato: richiederebbe una decisione dell'utente (servizio esterno, dato in uscita dal Mac).
# BACKUP_NOTIFY_CMD (solo test) sostituisce osascript; il testo è in $ALERT_MSG.
set -eu
. "$(dirname "$0")/lib.sh"; load_env "${1:?uso: backup-monitor.sh <env>}"
S="$D/state/$ENVN"; mkdir -p "$S"; chmod 700 "$S"; ST="$S/backup-alert.state"; LOG="$S/backup-monitor.log"; ( umask 077; touch "$LOG" ); chmod 600 "$LOG"
say() { printf '%s %s\n' "$(date '+%Y-%m-%d %H:%M:%S %Z')" "$*" >> "$LOG"; echo "$*"; }
date +%s > "$S/backup-monitor.last.tmp" && mv "$S/backup-monitor.last.tmp" "$S/backup-monitor.last"
REP=${BACKUP_ALERT_REPEAT_MIN:-360}; m=$(param_ok BACKUP_ALERT_REPEAT_MIN 1 10080) || { say "$m: uso 360"; REP=360; }
setstate() { printf 'state=%s\nnotified=%s\nsince=%s\ncause=%s\n' "$1" "$2" "$3" "${4:-}" > "$ST.tmp" && mv "$ST.tmp" "$ST"; }
rd() { sed -n "s/^$1=//p" "$ST" 2>/dev/null | head -1; }
orph=$(stage_orphans_report)   # dischi RAM di staging orfani (dati in chiaro in memoria): allarme come un backup vecchio; MAI smontati
if out=$(backup_health "$ENVN") && [ -z "$orph" ]; then setstate OK 0 "$(date +%s)"; exit 0; fi
out=$(printf '%s\n%s\n' "$out" "$orph")
MSG=$(printf '%s\n' "$out" | grep '^ATTENZIONE' | head -4 | tr '\n' ' '); NOW=$(date +%s); PREV=$(rd state); LAST=$(rd notified); SINCE=$(rd since); PCAUSE=$(rd cause)
# CAUSA = hash del testo senza i contatori che cambiano da soli (ore/minuti): un allarme DIVERSO (es. da OBSOLETO a FALLITO o a disco RAM orfano) non è soppresso dal dedup di quello precedente
CAUSE=$(alert_cause "$MSG")
case "${LAST:-}" in ''|*[!0-9]*) LAST=0;; esac; case "${SINCE:-}" in ''|*[!0-9]*) SINCE=$NOW;; esac; [ "$PREV" = ALERT ] || SINCE=$NOW
if [ "$PREV" = ALERT ] && [ "$CAUSE" = "$PCAUSE" ] && [ $((NOW - LAST)) -lt $((REP * 60)) ]; then say "ALLARME ATTIVO (già notificato): $MSG"; exit 1; fi
export ALERT_MSG="ASSUML backup ($ENVN): $MSG"
if [ -n "${BACKUP_NOTIFY_CMD:-}" ]; then sh -c "$BACKUP_NOTIFY_CMD"
else osascript -e 'on run argv' -e 'display notification (item 1 of argv) with title "ASSUML backup" sound name "Basso"' -e 'end run' "$ALERT_MSG"; fi >/dev/null 2>&1 && DELIV=1 || DELIV=0
if [ "$DELIV" = 1 ]; then setstate ALERT "$NOW" "$SINCE" "$CAUSE"; say "ALLARME notificato (comando di notifica ok, la visualizzazione non è verificabile): $MSG"; exit 1; fi
setstate UNDELIVERED "$LAST" "$SINCE" "$CAUSE"; say "ALLARME NON CONSEGNATO (notifica fallita; riprovo al prossimo giro): $MSG"; exit 3
