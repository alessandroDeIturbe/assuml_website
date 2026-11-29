#!/bin/sh
# SECURITY_EPOCH legato al CODICE (N3/N7): niente stack, niente Docker. Release finte in directory nuove (mktemp, lasciate in $TMPDIR).
set -eu
. "$(dirname "$0")/lib.sh"
T=$(mktemp -d "${TMPDIR:-/tmp}/epochtest.XXXXXX"); ok() { echo "OK  $1"; }; ko() { echo "KO  $1"; exit 1; }
MIN=$(cat "$D/SECURITY_EPOCH"); [ "$(cat "$D/../src/SECURITY_EPOCH")" -ge "$MIN" ] && ok "il sorgente corrente porta epoch >= soglia ($MIN)" || ko "src/SECURITY_EPOCH sotto soglia"
mk() { mkdir -p "$T/$1/src"; [ -z "${2:-}" ] || echo "$2" > "$T/$1/src/SECURITY_EPOCH"; }
mk nuova "$MIN"; epoch_ok "$T/nuova" >/dev/null && ok "release con epoch = soglia accettata" || ko "release valida rifiutata"
mk vecchia;      epoch_ok "$T/vecchia" >/dev/null 2>&1 && ko "checkout vecchio (senza src/SECURITY_EPOCH) accettato" || ok "checkout vecchio senza src/SECURITY_EPOCH rifiutato"
mk bassa 1;      epoch_ok "$T/bassa" >/dev/null 2>&1 && ko "epoch basso accettato" || ok "epoch inferiore alla soglia rifiutato"
mk spoof; echo 99 > "$T/spoof/.security_epoch"; epoch_ok "$T/spoof" >/dev/null 2>&1 && ko "timbro .security_epoch forgiato accettato" || ok "timbro .security_epoch (dello strumento) ignorato: conta solo il codice"
mk junk "abc";   epoch_ok "$T/junk" >/dev/null 2>&1 && ko "epoch non numerico accettato" || ok "epoch non numerico = 0, rifiutato"
( BG_ALLOW_BELOW_EPOCH=1; export BG_ALLOW_BELOW_EPOCH; epoch_ok "$T/vecchia" ) >/dev/null && ok "override esplicito solo test" || ko "override"
# N3b/N7: run-slot.sh rifiuta di avviare una release sotto soglia anche al boot (exit 0 => launchd non rilancia). Usa l'env passato (default iso) solo per caricare le variabili.
if [ -n "${1:-}" ]; then
  out=$("$D/run-slot.sh" "$1" "$T/vecchia" 1 2>&1) && rc=0 || rc=$?
  [ "$rc" = 0 ] && echo "$out" | grep -q 'sotto SECURITY_EPOCH' && ok "run-slot (boot/launchd) rifiuta la release sotto soglia, exit 0 (nessun riavvio a ciclo)" || ko "run-slot ha avviato o fallito male: rc=$rc $out"
fi
# R6-2: .build-ok controllato anche da run-slot (boot/launchd): release con epoch valido ma senza marcatore = non parte, exit 0, nessun listener
if [ -n "${1:-}" ]; then
  out=$("$D/run-slot.sh" "$1" "$T/nuova" 1 2>&1) && rc=0 || rc=$?
  [ "$rc" = 0 ] && echo "$out" | grep -q 'incompleta' && ok "run-slot rifiuta la release senza .build-ok (exit 0)" || ko "run-slot ha avviato o fallito male senza .build-ok: rc=$rc $out"
fi
# R5: BG_REQUIRE_COMMITTED=1 con epoch non tracciato: build rifiutata PRIMA di creare directory (nessuna release parziale)
if git -C "$D/.." ls-files --error-unmatch src/SECURITY_EPOCH >/dev/null 2>&1; then echo "SKIP  src/SECURITY_EPOCH è tracciato: prova del rifiuto non applicabile"
elif [ -n "${1:-}" ]; then
  RD="$DEPLOY_HOME/releases/$1"; mkdir -p "$RD"; before=$(ls "$RD" | wc -l | tr -d ' ')
  BG_ENV=$1 BG_REQUIRE_COMMITTED=1 "$D/bg.sh" build >/dev/null 2>&1 && ko "build con epoch non tracciato accettata" || ok "BG_REQUIRE_COMMITTED=1: build rifiutata"
  [ "$(ls "$RD" | wc -l | tr -d ' ')" = "$before" ] && ok "nessuna directory di release creata dal rifiuto" || ko "release parziale lasciata da build rifiutata"
fi
# R7-2: rotazione log (3 generazioni, mai più di 4 file); la generazione più vecchia è sovrascritta
L="$T/slot.log"; : > "$L"; rotate_log "$L"; [ ! -e "$L.1" ] && ok "rotate_log: file vuoto/assente non genera .1" || ko "rotate su vuoto"
for g in 1 2 3 4 5; do echo "gen$g" > "$L"; rotate_log "$L"; done
[ "$(cat "$L.1")" = gen5 ] && [ "$(cat "$L.2")" = gen4 ] && [ "$(cat "$L.3")" = gen3 ] && [ ! -e "$L.4" ] && [ ! -s "$L" ] && ok "rotate_log: 5 rotazioni = 3 generazioni (gen5,gen4,gen3), gen1/gen2 sovrascritte, nessun .4, file corrente vuoto" || ko "rotate_log generazioni"
chmod 644 "$L.1"; echo y > "$L"; rotate_log "$L"; [ "$(stat -f %Lp "$L")" = 600 ] && [ "$(stat -f %Lp "$L.1")" = 600 ] && [ "$(stat -f %Lp "$L.2")" = 600 ] && ok "R9-3: rotate_log lascia file corrente e generazioni a 600" || ko "permessi rotate_log"
echo "EPOCH: OK ($T)"
