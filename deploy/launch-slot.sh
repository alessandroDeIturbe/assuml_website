#!/bin/sh
# Entry point per launchd: <env> <blue|green|proxy>. Legge la release dallo stato; exec mantiene il PID.
set -eu
ENVN=$1; WHAT=$2
. "$(dirname "$0")/lib.sh"; load_env "$ENVN"; S="$D/state/$ENVN"
mkdir -p "$S"
if [ "$WHAT" = stack ]; then exec "$D/start-stack.sh" "$ENVN"; fi
# attende DB e storage (dopo un riavvio partono dopo il login)
wait_ready 45 || { echo "stack non pronto"; exit 1; }
if [ "$WHAT" = proxy ]; then BG_ENV=$ENVN exec "$D/bg.sh" proxy; fi
[ -f "$S/$WHAT.release" ] || { echo "nessuna release per $WHAT"; exit 0; }
# slot fermato di proposito (bg.sh stop scrive 'stop'): launchd non lo rilancia dopo il kill
[ "$(cat "$S/$WHAT.want" 2>/dev/null)" != stop ] || { echo "slot $WHAT fermato (want=stop)"; exit 0; }
case "$ENVN:$WHAT" in prod:blue) dP=3301;; prod:green) dP=3302;; *:blue) dP=3311;; *:green) dP=3312;; esac
if [ "$WHAT" = blue ]; then P=${BG_BLUE_PORT:-$dP}; else P=${BG_GREEN_PORT:-$dP}; fi
echo $$ > "$S/$WHAT.pid"
# log dello slot: rotazione all'avvio (3 generazioni) e redirezione qui (il file di launchd resta per i soli messaggi dello script)
chmod 700 "$S" 2>/dev/null || true; rotate_log "$S/$WHAT.log"; ( umask 077; touch "$S/$WHAT.log" ); chmod 600 "$S/$WHAT.log"
exec "$D/run-slot.sh" "$ENVN" "$DEPLOY_HOME/releases/$ENVN/$(cat "$S/$WHAT.release")" "$P" >> "$S/$WHAT.log" 2>&1
