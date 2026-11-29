#!/bin/sh
# Test launchd su env <env> (default test): agenti stack/proxy/slot, riavvio dopo kill -9, e SIMULAZIONE dell'ordine post-riavvio
# (stop dei SOLI container del progetto + kill degli slot + riavvio agente stack). NON riavvia il Mac né Colima (condiviso).
set -eu
export TRUST_CF=0   # proxy dei test: nessun IP client fidato (obbligatorio esplicito)
. "$(dirname "$0")/lib.sh"; load_env "${1:-test}"
export BG_ENV=$ENVN; BG="$D/bg.sh"; S="$D/state/$ENVN"; export PATH=/opt/homebrew/opt/node@22/bin:$PATH
PP=${BG_PROXY_PORT:-3310}; BP=${BG_BLUE_PORT:-3311}; GP=${BG_GREEN_PORT:-3312}
hc() { curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$BP/api/health"; }   # /api/health solo sulla porta dello slot: il proxy lo blocca (404)
ok() { echo "OK  $1"; }; ko() { echo "KO  $1"; exit 1; }
REL=$(ls -t "$DEPLOY_HOME/releases/$ENVN" | grep -E '^[0-9]{8}_' | head -1); [ -n "$REL" ] || ko "nessuna release in $DEPLOY_HOME/releases/$ENVN"
BG_FORCE=1 "$BG" stop blue || true; BG_FORCE=1 "$BG" stop green || true
: > "$S/active"; : > "$S/previous"; : > "$S/previous.release"
trap '"$D/launchd.sh" uninstall "$ENVN" >/dev/null 2>&1; BG_FORCE=1 "$BG" stop blue; BG_FORCE=1 "$BG" stop green' EXIT
"$D/launchd.sh" install "$ENVN" >/dev/null
"$BG" preview "$REL" >/dev/null; "$BG" switch >/dev/null
code() { curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$PP$1"; }
wait200() { i=0; until [ "$(code "$1")" = 200 ]; do i=$((i+1)); [ $i -gt "${2:-60}" ] && return 1; sleep 2; done; }
wait200 /accedi 30 && ok "stack+slot+proxy sotto launchd, live ($REL)" || ko "non live"
P1=$(cat "$S/blue.pid"); kill -9 "$P1"; wait200 /accedi 30 || ko "slot non riavviato"
P2=$(cat "$S/blue.pid"); [ -n "$P2" ] && [ "$P1" != "$P2" ] && kill -0 "$P2" && ok "slot riavviato da launchd dopo kill -9 ($P1 -> $P2)" || ko "pid invariato"
PX=$(launchctl print "gui/$(id -u)/ch.assuml.$ENVN.proxy" | awk '/pid =/{print $3}'); kill -9 "$PX"; wait200 /accedi 30 && ok "proxy riavviato dopo kill -9" || ko "proxy"

[ "$(code /api/health)" = 404 ] && ok "N5: /api/health NON raggiungibile dal proxy (404)" || ko "health esposto dal proxy"
# N3b: stop di uno slot non-live sotto launchd = resta fermo (prima: kill => KeepAlive lo rilanciava); poi preview lo riavvia
"$BG" preview "$REL" >/dev/null && nc -z 127.0.0.1 "$GP" && ok "slot green avviato sotto launchd" || ko "green non avviato"
"$BG" stop green; sleep 14
nc -z 127.0.0.1 "$GP" 2>/dev/null && ko "stop inefficace: launchd ha rilanciato green" || ok "stop sotto launchd: green resta fermo (KeepAlive non lo rilancia)"
"$BG" preview "$REL" >/dev/null && nc -z 127.0.0.1 "$GP" && ok "dopo stop, preview riavvia green (want=run)" || ko "green non riavviato"
"$BG" stop green; sleep 2

# WEB-A03 automatico: l'agente logrotate REALE (kickstart) ruota il log del proxy oltre soglia (default 20 MB), permessi 600, il proxy continua a servire
LR="ch.assuml.$ENVN.logrotate"; PL="$S/launchd-proxy.log"
launchctl print "gui/$(id -u)/$LR" 2>/dev/null | grep -q calendarinterval && ok "agente logrotate installato con StartCalendarInterval" || ko "agente logrotate assente o senza calendario"
[ "$(stat -f %Lp "$PL")" = 600 ] && ok "launchd-proxy.log creato a 600 (prima della rotazione)" || ko "launchd-proxy.log non 600 ($(stat -f %Lp "$PL"))"
dd if=/dev/zero bs=1048576 count=21 2>/dev/null >> "$PL"   # append: il proxy lo tiene aperto
launchctl kickstart "gui/$(id -u)/$LR"; i=0; until [ -s "$PL.1" ] && [ "$(wc -c < "$PL" | tr -d ' ')" -lt 1048576 ]; do i=$((i+1)); [ $i -gt 30 ] && break; sleep 1; done
[ "$(wc -c < "$PL.1" | tr -d ' ')" -ge 22020096 ] && [ "$(wc -c < "$PL" | tr -d ' ')" -lt 1048576 ] && [ "$(stat -f %Lp "$PL")" = 600 ] && [ "$(stat -f %Lp "$PL.1")" = 600 ] && ok "agente logrotate: launchd-proxy.log ruotato (.1 >= 21 MB, corrente < 1 MB, 600)" || ko "rotazione dell'agente non avvenuta"
[ "$(tr -cd '\000' < "$PL" | wc -c | tr -d ' ')" = 0 ] && ok "nessun file sparso/NUL dopo il troncamento (launchd scrive in append)" || ko "NUL nel log dopo copytruncate"
[ "$(code /accedi)" = 200 ] && ok "il proxy serve ancora dopo la rotazione" || ko "proxy KO dopo rotazione"
# scritture REALI di launchd DOPO il troncamento (1): il proxy riavviato scrive la riga di avvio in testa al file troncato, senza buchi/NUL
PX2=$(launchctl print "gui/$(id -u)/ch.assuml.$ENVN.proxy" | awk '/pid =/{print $3}'); kill -9 "$PX2"; wait200 /accedi 30 || ko "proxy non riavviato dopo la rotazione"
[ "$(head -c 6 "$PL")" = "proxy " ] && [ "$(tr -cd '\000' < "$PL" | wc -c | tr -d ' ')" = 0 ] && [ "$(wc -c < "$PL" | tr -d ' ')" -lt 1024 ] && ok "launchd scrive dopo il troncamento: riga di avvio del proxy riavviato in testa al file, 0 NUL, nessun file sparso" || ko "scrittura dopo troncamento anomala (primi byte: $(head -c 12 "$PL" | od -c | head -1))"
# (2) writer launchd CONTINUO ruotato mentre scrive (agente temporaneo, log nuovo con timestamp, nessuna cancellazione): nessun NUL, righe contigue (gap <= 2)
LW="ch.assuml.$ENVN.lrwriter"; LWF="$S/launchd-lrwriter-$(date +%s).log"; LWP="$HOME/Library/LaunchAgents/$LW.plist"
printf '<?xml version="1.0" encoding="UTF-8"?><!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd"><plist version="1.0"><dict><key>Label</key><string>%s</string><key>ProgramArguments</key><array><string>/bin/sh</string><string>-c</string><string>i=0; while :; do i=$((i+1)); echo "n $i"; sleep 0.02; done</string></array><key>RunAtLoad</key><true/><key>StandardOutPath</key><string>%s</string><key>StandardErrorPath</key><string>%s</string></dict></plist>\n' "$LW" "$LWF" "$LWF" > "$LWP"
( umask 077; touch "$LWF" ); launchctl bootstrap "gui/$(id -u)" "$LWP"; sleep 2
BG_LOG_MAX_MB=0 "$BG" logrotate >/dev/null 2>&1; sleep 2
launchctl bootout "gui/$(id -u)/$LW"; mv "$LWP" "$LWP.$(date +%s).removed"; sleep 1
LAST=$(tail -n 1 "$LWF.1" | awk '{print $2}'); FIRST=$(head -n 1 "$LWF" | awk '{print $2}')
[ -s "$LWF.1" ] && [ -s "$LWF" ] && [ "$(cat "$LWF.1" "$LWF" | tr -cd '\000' | wc -c | tr -d ' ')" = 0 ] && ok "writer launchd continuo: rotazione mentre scrive, nessun NUL né buco" || ko "writer continuo: file vuoti o NUL"
[ -n "$LAST" ] && [ -n "$FIRST" ] && [ $((FIRST - LAST - 1)) -le 2 ] && [ $((FIRST - LAST - 1)) -ge 0 ] && ok "writer launchd continuo: righe contigue attraverso la rotazione (perse: $((FIRST - LAST - 1)); copytruncate non garantisce 0)" || ko "writer continuo: righe perse oltre il limite (last=$LAST first=$FIRST)"

# simulazione post-riavvio: DB e storage giù, slot e proxy morti, poi riparte l'agente stack
dc stop >/dev/null 2>&1; kill -9 "$(cat "$S/blue.pid")" 2>/dev/null || true
sleep 3; [ "$(hc)" != 200 ] && ok "senza stack il servizio NON risulta sano (health)" || ko "health verde senza DB"
launchctl kickstart -k "gui/$(id -u)/ch.assuml.$ENVN.stack"
i=0; until [ "$(hc)" = 200 ]; do i=$((i+1)); [ $i -gt 90 ] && break; sleep 2; done; [ "$(hc)" = 200 ] && ok "dopo l'agente stack: container su, slot riavviato, /api/health ok (DB+storage)" || ko "ripartenza completa non riuscita"
dc ps --format '{{.Service}} {{.State}}' | tr '\n' ' '; echo
lsof -iTCP:3300-3499 -sTCP:LISTEN -P -n | awk -v p="$PP" 'NR>1 && $9 !~ /^127\.0\.0\.1:/ {print}' | grep . && ko "bind non loopback" || ok "tutti i listener solo su 127.0.0.1"
# R7-2: sotto launchd il log dello slot è in state/<env>/blue.log (non nel file di launchd), ruotato a ogni avvio e senza stack
[ -s "$S/blue.log" ] && ok "log dello slot in $S/blue.log ($(wc -c < "$S/blue.log" | tr -d ' ') byte)" || ko "log dello slot assente"
[ -s "$S/blue.log.1" ] && ok "rotazione all'avvio: blue.log.1 presente (dopo i riavvii forzati)" || ko "nessuna rotazione"
echo "LAUNCHD: OK (riavvio fisico del Mac NON eseguito)"
