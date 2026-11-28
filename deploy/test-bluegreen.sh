#!/bin/sh
# Test reale blue-green su stack <env> (default test): switch/rollback, health reale DB+storage, A9 (preview dopo switch non sovrascrive il rollback),
# SECURITY_EPOCH, rollback con slot manomesso o spento. Nessuna cancellazione: stato e release si creano in directory nuove.
set -eu
export TRUST_CF=0   # proxy dei test: nessun IP client fidato (obbligatorio esplicito)
. "$(dirname "$0")/lib.sh"; load_env "${1:-test}"
export BG_ENV=$ENVN EXPOSE_SLOT=1; BG="$D/bg.sh"; S="$D/state/$ENVN"; R="$DEPLOY_HOME/releases/$ENVN"; mkdir -p "$S" "$R"
export PATH=/opt/homebrew/opt/node@22/bin:$PATH
PP=${BG_PROXY_PORT:-3310}
ok() { echo "OK  $1"; }; ko() { echo "KO  $1"; exit 1; }
slot() { curl -s -D- -o /dev/null "http://127.0.0.1:$PP/" | tr -d '\r' | awk -F': ' 'tolower($1)=="x-bg-slot"{print $2}'; }
code() { curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$PP/accedi"; }
rel() { "$BG" status | sed -n "s/^$1: up .*release=//p"; }
export BG_FORCE=1; "$BG" stop blue || true; "$BG" stop green || true; unset BG_FORCE
: > "$S/active"; : > "$S/previous"; : > "$S/previous.release"     # stato azzerato per troncamento
V1=$("$BG" build); V2=$("$BG" build); V3=$("$BG" build)
"$BG" proxy >/dev/null 2>&1 & PX=$!; trap 'kill $PX 2>/dev/null; BG_FORCE=1 "$BG" stop blue; BG_FORCE=1 "$BG" stop green' EXIT
"$BG" preview "$V1" >/dev/null; "$BG" switch >/dev/null; sleep 2
[ "$(slot)" = blue ] && [ "$(code)" = 200 ] && ok "live=blue ($V1) via proxy" || ko "live blue"

# release rotta (copia senza .next) -> health KO, live invariato
rsync -a --exclude .next "$R/$V2/" "$R/bad-$$/"
"$BG" preview "bad-$$" >/dev/null 2>&1 && ko "release rotta avviata" || ok "release rotta rifiutata dall'health check"
"$BG" switch >/dev/null 2>&1 && ko "switch su slot rotto" || ok "switch annullato"
[ "$(slot)" = blue ] && [ "$(code)" = 200 ] && ok "live invariato" || ko "live cambiato"

# release incompleta (build non terminata: manca .build-ok) rifiutata prima ancora di avviare lo slot
rsync -a --exclude .build-ok "$R/$V1/" "$R/incomplete-$$/"
"$BG" preview "incomplete-$$" 2>&1 | grep -q 'incompleta' && ok "release senza .build-ok rifiutata" || ko "release incompleta accettata"
[ "$(slot)" = blue ] && ok "live invariato dopo rifiuto" || ko "live cambiato"

# B1: health legge DB e storage reali
DATABASE_URL_OVERRIDE='postgresql://x:y@127.0.0.1:1/z' "$BG" preview "$V2" >/dev/null 2>&1 && ko "slot con DB irraggiungibile passato" || ok "slot con DB irraggiungibile NON sano"
"$BG" switch >/dev/null 2>&1 && ko "switch con DB rotto" || ok "switch rifiutato con DB rotto"
MINIO_SECRET_KEY_OVERRIDE='sbagliata' "$BG" preview "$V2" >/dev/null 2>&1 && ko "slot con storage rotto passato" || ok "slot con storage (credenziali errate) NON sano"
[ "$(slot)" = blue ] && ok "live invariato dopo health negativi" || ko "live cambiato"

# B5: release sotto SECURITY_EPOCH rifiutata
rsync -a "$R/$V1/" "$R/lowepoch-$$/"; echo 0 > "$R/lowepoch-$$/src/SECURITY_EPOCH"; echo 99 > "$R/lowepoch-$$/.security_epoch"   # il vecchio timbro .security_epoch NON conta più
"$BG" preview "lowepoch-$$" >/dev/null 2>&1 && ko "release sotto epoch accettata" || ok "release sotto SECURITY_EPOCH rifiutata"
BG_ALLOW_BELOW_EPOCH=1 "$BG" preview "lowepoch-$$" >/dev/null 2>&1 && ok "override esplicito BG_ALLOW_BELOW_EPOCH funziona (solo test)" || ko "override"

# switch V2, poi A9
"$BG" preview "$V2" >/dev/null; "$BG" switch >/dev/null; sleep 1
[ "$(slot)" = green ] && [ "$(rel green)" = "$V2" ] && ok "switch -> green ($V2), rollback armato su blue ($V1)" || ko "switch"
"$BG" stop green >/dev/null 2>&1 && ko "stop del live consentito" || ok "stop dello slot live rifiutato senza BG_FORCE"
"$BG" preview "$V3" >/dev/null 2>&1 && ko "A9: preview ha sovrascritto lo slot di rollback" || ok "A9: preview V3 rifiutato con rollback armato"
[ "$(rel blue)" = "$V1" ] && ok "A9: blue esegue ancora V1" || ko "A9: blue non è più V1"
"$BG" rollback >/dev/null; sleep 1
[ "$(slot)" = blue ] && [ "$(rel blue)" = "$V1" ] && [ "$(code)" = 200 ] && ok "A9: rollback torna a V1 (release vera)" || ko "rollback non su V1"

# commit libera lo slot: preview V3 ok, ma rollback non più armato verso V2
"$BG" commit >/dev/null; "$BG" preview "$V3" >/dev/null && ok "dopo commit preview V3 consentito" || ko "preview dopo commit"
"$BG" rollback >/dev/null 2>&1 && ko "rollback senza armo" || ok "rollback rifiutato: nessun rollback armato dopo commit"

# slot manomesso: il rollback verifica la release registrata
"$BG" switch >/dev/null; sleep 1; [ "$(slot)" = green ] && ok "switch -> green ($V3), rollback armato su blue ($V1)" || ko "switch V3"
echo "$V2" > "$S/blue.release"
"$BG" rollback >/dev/null 2>&1 && ko "rollback su slot con release diversa" || ok "rollback rifiutato: lo slot non esegue la release registrata"
echo "$V1" > "$S/blue.release"
# slot spento
BG_FORCE=0 "$BG" stop blue; "$BG" rollback >/dev/null 2>&1 && ko "rollback su slot morto" || ok "rollback rifiutato con slot spento"
[ "$(slot)" = green ] && [ "$(code)" = 200 ] && ok "live ancora green ($V3)" || ko "live perso"
echo "BLUE-GREEN: tutti i test OK"
