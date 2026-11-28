#!/bin/sh
# Tunnel Cloudflare come servizio launchd UTENTE: nessun terminale aperto, nessun root.
#   sh deploy/tunnel.sh start  [env]   scrive il plist (SENZA token) e lo carica: parte subito, riparte a ogni login e se crasha
#   sh deploy/tunnel.sh stop   [env]   scarica l'agente e sposta il plist: resta SPENTO anche dopo un nuovo login
#   sh deploy/tunnel.sh status [env]   stato dell'agente, ultime righe di log e risposta dell'indirizzo pubblico
#   sh deploy/tunnel.sh plist  [env]   stampa il plist (per controllo/test), non installa nulla
#   sh deploy/tunnel.sh run    [env]   interno (lo chiama launchd): legge il token e fa exec di cloudflared
# Il token (CF_TUNNEL_TOKEN) sta SOLO in deploy/env/cloudflare-prerequisiti.env (600, ignorato da Git). Lo legge `run` e lo passa a
# cloudflared come variabile d'ambiente TUNNEL_TOKEN: non è nel plist, non è negli argomenti del processo (non visibile con `ps`).
# Limite: come gli altri agenti utente parte al LOGIN (FileVault Off, sleep dopo 1 minuto). Alternativa a livello di sistema (parte al boot,
# richiede sudo): `sudo cloudflared service install <token>`: non è gestita da questo script.
# AVVIARE IL TUNNEL = PUBBLICARE IL SITO su Internet (se il Worker e il VPC Service sono configurati).
set -eu
CMD=${1:-}; ENVN=${2:-prod}
. "$(dirname "$0")/lib.sh"; check_envname "$ENVN"
ENVF=${CF_ENV_FILE:-$D/env/cloudflare-prerequisiti.env}
L=ch.assuml.$ENVN.tunnel; AD=${LAUNCHAGENTS_DIR:-$HOME/Library/LaunchAgents}; F="$AD/$L.plist"; LOG="$D/state/$ENVN/launchd-tunnel.log"
getv() { sed -n "s/^$1=//p" "$ENVF" 2>/dev/null | head -1; }   # SOLO la riga richiesta: il file ha righe con spazi/commenti, non si fa "source"

plist() {
cat <<P
<?xml version="1.0" encoding="UTF-8"?><!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>Label</key><string>$L</string>
<key>ProgramArguments</key><array><string>/bin/sh</string><string>$D/tunnel.sh</string><string>run</string><string>$ENVN</string></array>
<key>EnvironmentVariables</key><dict><key>PATH</key><string>/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin</string><key>HOME</key><string>$HOME</string><key>ASSUML_DEPLOY_HOME</key><string>$DEPLOY_HOME</string></dict>
<key>RunAtLoad</key><true/>
<key>KeepAlive</key><dict><key>SuccessfulExit</key><false/></dict>
<key>ThrottleInterval</key><integer>30</integer>
<key>StandardOutPath</key><string>$LOG</string>
<key>StandardErrorPath</key><string>$LOG</string>
</dict></plist>
P
}

need() {   # prerequisiti: token presente e cloudflared installato (si fallisce PRIMA di installare l'agente)
  [ -n "$(getv CF_TUNNEL_TOKEN)" ] || { echo "ERRORE: CF_TUNNEL_TOKEN vuoto o assente in $ENVF" >&2; return 2; }
  command -v cloudflared >/dev/null 2>&1 || { echo "ERRORE: cloudflared non installato (brew install cloudflared)" >&2; return 2; }
}

case "$CMD" in
  run)
    need || exit 2
    TUNNEL_TOKEN=$(getv CF_TUNNEL_TOKEN); export TUNNEL_TOKEN
    exec "$(command -v cloudflared)" tunnel --no-autoupdate run ;;
  plist) plist ;;
  start)
    need || exit 2
    mkdir -p "$AD" "$D/state/$ENVN"; chmod 700 "$D/state/$ENVN"; ( umask 077; touch "$LOG" ); chmod 600 "$LOG"
    plist > "$F"
    launchctl bootout "gui/$(id -u)/$L" 2>/dev/null || true
    launchctl bootstrap "gui/$(id -u)" "$F" && echo "tunnel avviato: agente $L (il sito risponde al dominio pubblico solo se il proxy locale è attivo)" ;;
  stop)
    launchctl bootout "gui/$(id -u)/$L" 2>/dev/null || true
    i=0; while launchctl print "gui/$(id -u)/$L" >/dev/null 2>&1 && [ $i -lt 20 ]; do i=$((i+1)); sleep 0.5; done
    if launchctl print "gui/$(id -u)/$L" >/dev/null 2>&1; then echo "ERRORE: $L ancora caricato dopo bootout" >&2; exit 1; fi
    if [ -f "$F" ]; then mv "$F" "$F.removed.$(date +%Y%m%d_%H%M%S)_$$" && echo "tunnel fermato e disabilitato: $L"; else echo "tunnel già fermo: $L"; fi ;;
  status)
    if launchctl print "gui/$(id -u)/$L" >/dev/null 2>&1; then
      echo "agente: CARICATO ($L)"; launchctl list | awk -v l="$L" '$3==l{print "pid="$1" ultimo exit="$2}'
    else echo "agente: NON caricato ($L)"; fi
    [ -f "$LOG" ] && { echo "--- ultime righe del log:"; tail -n 5 "$LOG" | cut -c1-200; }
    dom=$(getv CF_DOMAIN); [ -n "$dom" ] && echo "indirizzo pubblico https://$dom/ -> HTTP $(curl -s -o /dev/null -m 8 -w '%{http_code}' "https://$dom/" || echo n/d)" || true ;;
  *) echo "uso: tunnel.sh start|stop|status|plist|run [env=prod]" >&2; exit 2 ;;
esac
