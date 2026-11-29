#!/bin/sh
# Gate BG_REQUIRE_COMMITTED (R6-1, R7-3) in un repo git USA-E-GETTA in una directory temporanea (nessun commit nel progetto reale, nessun Docker/DB).
# La build vera è sostituita da uno shim npm/npx (NODE_DIR) che esce 0: si prova la decisione del gate (su TUTTI i file che finiscono nella release) e la creazione (o no) della release.
set -eu
D="$(cd "$(dirname "$0")" && pwd)"; T=$(mktemp -d "${TMPDIR:-/tmp}/gatetest.XXXXXX"); ok() { echo "OK  $1"; }; ko() { echo "KO  $1"; exit 1; }
RP="$T/repo"; mkdir -p "$RP/deploy/env" "$RP/src" "$RP/public" "$T/shim" "$T/home"
cp "$D/bg.sh" "$D/lib.sh" "$D/SECURITY_EPOCH" "$RP/deploy/"
printf '#!/bin/sh\nexit 0\n' > "$T/shim/npm"; cp "$T/shim/npm" "$T/shim/npx"; chmod +x "$T/shim/npm" "$T/shim/npx"
printf 'COMPOSE_PROJECT_NAME=g\nPG_PORT=1\nPOSTGRES_USER=u\nPOSTGRES_PASSWORD=p\nPOSTGRES_DB=d\nMINIO_PORT=2\n' > "$RP/deploy/env/g.env"
echo 3 > "$RP/src/SECURITY_EPOCH"; echo a > "$RP/src/a.js"; echo '{}' > "$RP/package.json"; echo 'module.exports={}' > "$RP/tailwind.config.js"; echo pub > "$RP/public/x.txt"; echo '*.md' > "$RP/.gitignore"
cd "$RP"; git init -q; git config user.email t@t.local; git config user.name t; git config commit.gpgsign false
export ASSUML_DEPLOY_HOME="$T/home" NODE_DIR="$T/shim" BG_ENV=g; R="$T/home/releases/g"; mkdir -p "$R"
n() { ls "$R" | wc -l | tr -d ' '; }
build() { BG_REQUIRE_COMMITTED=1 "$RP/deploy/bg.sh" build >"$T/out.txt" 2>&1; }
refuse() { b=$(n); build && ko "$1: build accettata" || { [ "$(n)" = "$b" ] && ok "$1: rifiutata, nessuna directory creata" || ko "$1: release parziale"; }; }
accept() { sleep 1; b=$(n); build || { cat "$T/out.txt"; ko "$1: rifiutata"; }; [ "$(n)" = $((b+1)) ] && ok "$1: accettata" || ko "$1: nessuna release"; }
refuse "tutto non tracciato"
git add -A src package.json; refuse "epoch e src SOLO in staging (nessun commit; tailwind/public/.gitignore non tracciati)"
git add -A .gitignore tailwind.config.js public; git commit -qm base; accept "tutto committato"
sleep 1; BG_REQUIRE_COMMITTED= "$RP/deploy/bg.sh" build >"$T/o2.txt" 2>&1 && ok "senza BG_REQUIRE_COMMITTED la build prosegue (solo AVVISO)" || ko "senza flag"
echo 9 > src/SECURITY_EPOCH; refuse "epoch tracciato ma MODIFICATO a mano (9 al posto di 3)"; echo 3 > src/SECURITY_EPOCH
echo b > src/a.js; refuse "codice in src modificato e non committato"; echo a > src/a.js
echo 'module.exports={evil:1}' > tailwind.config.js; refuse "R7-3: tailwind.config.js modificato (fuori da src/prisma)"; echo 'module.exports={}' > tailwind.config.js
echo evil > public/evil.txt; refuse "R7-3: public/evil.txt nuovo non tracciato"; mv public/evil.txt "$T/evil.spostato"
echo nota > src/note.md; refuse "R7-3: src/note.md ignorato da .gitignore ma incluso nella release"; mv src/note.md "$T/note.spostato"
echo n > src/nuovo.js; refuse "file nuovo non tracciato in src"; mv src/nuovo.js "$T/nuovo.spostato"
echo x > src/20261127_000000_a_pre-modification.js; accept "backup *pre-modification* ignorati"
mkdir x_drop; echo s > x_drop/client_secret_1.json; echo s > client_secret_2.json; accept "cartella x_* e client_secret*.json non committati: ESCLUSI dalla release (nessun segreto copiato)"; mv x_drop "$T/x_drop.spostato"; mv client_secret_2.json "$T/cs2.spostato"
echo c > src/a.js; git add src/a.js; refuse "modifica di src/a.js in staging"; git reset -q HEAD src/a.js; echo a > src/a.js
mv src/a.js "$T/a.spostato"; refuse "file tracciato di src cancellato dal working tree"; mv "$T/a.spostato" src/a.js
accept "stato ripristinato = pulito"
# l'ID della release copre TUTTO il contenuto: cambiando public/x.txt (committato) l'hash cambia
id1=$(ls "$R" | sort | tail -1 | awk -F- '{print $NF}'); echo pub2 > public/x.txt; git commit -qam pub2; accept "public/x.txt committato e cambiato"
id2=$(ls "$R" | sort | tail -1 | awk -F- '{print $NF}'); [ "$id1" != "$id2" ] && ok "ID release cambia con public/ ($id1 -> $id2)" || ko "hash release non copre public/"
# WEB-A03b: file con spazi/apostrofi nel nome: stessa lista per gate e hash (nessun errore shasum, l'ID cambia col contenuto, il gate li controlla come gli altri)
SP1="public/con spazio.txt"; SP2="public/it's a \"test\".txt"; echo v1 > "$SP1"; echo v1 > "$SP2"
refuse "file con spazi/apostrofi nuovi non tracciati"
git add -A public; git commit -qm sp1; accept "file con spazi/apostrofi committati"
! grep -q 'shasum' "$T/out.txt" && ok "nessun errore shasum con nomi con spazi" || ko "shasum: errori con nomi con spazi"
s1=$(ls "$R" | sort | tail -1 | awk -F- '{print $NF}'); echo v2 > "$SP1"; refuse "file con spazi modificato e non committato"
git commit -qam sp2; accept "file con spazi modificato e committato"; s2=$(ls "$R" | sort | tail -1 | awk -F- '{print $NF}')
[ "$s1" != "$s2" ] && ok "l'ID release cambia col contenuto di un file con spazi ($s1 -> $s2)" || ko "hash release NON copre i file con spazi"
echo v3 > "$SP2"; refuse "file con apostrofo modificato e non committato"; echo v1 > "$SP2"
# security R12: git assume-unchanged / skip-worktree nascondono le modifiche a `git diff`: il gate confronta i CONTENUTI (blob di HEAD) di sorgente e copia
git update-index --assume-unchanged src/a.js; echo b > src/a.js; refuse "R12: src/a.js modificato con assume-unchanged"; echo a > src/a.js; git update-index --no-assume-unchanged src/a.js
git update-index --skip-worktree src/a.js; echo b > src/a.js; refuse "R12: src/a.js modificato con skip-worktree"; echo a > src/a.js; git update-index --no-skip-worktree src/a.js
accept "R12: flag rimossi, stato pulito"
# QA N2: rsync dell'elenco fallito = build rifiutata PRIMA di creare la release (prima il `|| true` lo ignorava e si hashava un elenco vuoto)
printf '#!/bin/sh\nexit 23\n' > "$T/shim/rsync"; chmod +x "$T/shim/rsync"; refuse "N2: rsync fallito"; mv "$T/shim/rsync" "$T/rsync.off.1"
# security R12 TOCTOU: un file cambia tra hash e copia (shim rsync che modifica la destinazione dopo la copia reale): niente .build-ok
RS=$(command -v rsync); printf '#!/bin/sh\n%s "$@"; rc=$?\ncase " $* " in *" -n "*) ;; *) for d in "$@"; do :; done; echo tampered >> "$d/src/a.js";; esac\nexit $rc\n' "$RS" > "$T/shim/rsync"; chmod +x "$T/shim/rsync"
sleep 1; b=$(n); build && ko "R12: TOCTOU: build accettata" || { grep -q "cambiati tra hash e copia" "$T/out.txt" && ok "R12: TOCTOU: build rifiutata (per il motivo giusto)" || { cat "$T/out.txt"; ko "R12: TOCTOU: rifiutata per un altro motivo"; }; }
nb=$(ls "$R" | while read -r r; do [ -f "$R/$r/.build-ok" ] && echo "$r"; done | wc -l | tr -d ' '); [ "$nb" = "$b" ] && ok "R12: TOCTOU: nessuna nuova release con .build-ok" || ko "R12: TOCTOU: .build-ok scritto ($nb vs $b)"; mv "$T/shim/rsync" "$T/rsync.off.2"
# QA R3-2: un file NUOVO compare nel sorgente tra dry-run (elenco/hash) e copia reale: la copia lo includerebbe senza hash. Lo shim lo crea subito prima della copia reale (non del dry-run)
printf '#!/bin/sh\ncase " $* " in *" -n "*) exec %s "$@";; esac\np=; l=; for a in "$@"; do p=$l; l=$a; done\necho late > "${p}public/late-file.txt"\nexec %s "$@"\n' "$RS" "$RS" > "$T/shim/rsync"; chmod +x "$T/shim/rsync"
sleep 1; b=$(n); nb0=$(ls "$R" | while read -r r; do [ -f "$R/$r/.build-ok" ] && echo "$r"; done | wc -l | tr -d ' ')
build && ko "R3-2: file comparso tra dry-run e copia: build accettata" || { grep -q "file diversi dall'elenco hashato" "$T/out.txt" && ok "R3-2: file comparso tra dry-run e copia: build rifiutata (per il motivo giusto)" || { cat "$T/out.txt"; ko "R3-2: rifiutata per un altro motivo"; }; }
nb=$(ls "$R" | while read -r r; do [ -f "$R/$r/.build-ok" ] && echo "$r"; done | wc -l | tr -d ' '); [ "$nb" = "$nb0" ] && ok "R3-2: nessuna nuova release con .build-ok" || ko "R3-2: .build-ok scritto"
mv "$T/shim/rsync" "$T/rsync.off.3"; mv "$RP/public/late-file.txt" "$T/late.spostato"; accept "R3-2: sorgente ripristinato, build accettata"
# R7-4: bg.sh status esce 0 anche senza backup (env senza last_backup.json/last_failure.txt)
"$RP/deploy/bg.sh" status >"$T/st.txt" 2>&1 && grep -q 'backup: ultimo ok mai' "$T/st.txt" && ok "R7-4: bg.sh status exit 0 senza backup ('backup: ultimo ok mai')" || { cat "$T/st.txt"; ko "bg.sh status fallisce senza backup"; }
# security R13: `bg.sh status` con log degli slot assenti (slot mai avviati): niente errore su stderr (prima: "green.log: No such file"), dimensioni 0
"$RP/deploy/bg.sh" status >"$T/st2.out" 2>"$T/st2.err"; [ ! -s "$T/st2.err" ] && grep -q 'log slot (byte): blue=0 green=0' "$T/st2.out" && ok "R13: bg.sh status senza log: nessun errore su stderr, dimensioni 0" || { cat "$T/st2.err"; cat "$T/st2.out"; ko "R13: bg.sh status con log assenti: errore su stderr o dimensione vuota"; }
# security R17-2: backup ASSENTE/OBSOLETO segnalato da `bg.sh status` (soglia BACKUP_MAX_AGE_HOURS, default 36 h = giornaliero + margine); data non valida = obsoleto (fail-safe)
BKD="$T/home/backups/g"; mkdir -p "$BKD"; st() { "$RP/deploy/bg.sh" status 2>&1; }
st | grep -q 'ATTENZIONE backup: ASSENTE' && ok "R17-2: nessun backup registrato = ATTENZIONE ASSENTE" || ko "R17-2: assenza di backup non segnalata"
printf '{"file":"x","time":"%s","offsite":false}\n' "$(date +%Y%m%d_%H%M%S)" > "$BKD/last_backup.json"
st | grep -q 'ATTENZIONE backup: OBSOLETO' && ko "R17-2: backup recente segnalato obsoleto" || ok "R17-2: backup recente non segnalato"
printf '{"file":"x","time":"20200101_000000","offsite":false}\n' > "$BKD/last_backup.json"
st | grep -q 'ATTENZIONE backup: OBSOLETO' && ok "R17-2: backup vecchio = ATTENZIONE OBSOLETO" || ko "R17-2: backup vecchio non segnalato"
BACKUP_MAX_AGE_HOURS=100000 "$RP/deploy/bg.sh" status 2>&1 | grep -q 'OBSOLETO' && ko "R17-2: soglia configurabile ignorata" || ok "R17-2: soglia configurabile (BACKUP_MAX_AGE_HOURS=100000 accetta il backup vecchio)"
printf '{"file":"x","time":"non-una-data","offsite":false}\n' > "$BKD/last_backup.json"
st | grep -q 'ATTENZIONE backup: OBSOLETO' && ok "R17-2: data non valida = OBSOLETO (fail-safe)" || ko "R17-2: data non valida accettata"
# security R17-1: dati IN CHIARO lasciati in work/ da backup/restore: quantità, dimensione, permessi e rischio segnalati (mai cancellati)
st | grep -q 'work in chiaro: nessuno' && ok "R17-1: nessuna cartella work in chiaro = 'nessuno'" || ko "R17-1: stato iniziale"
WK="$T/home/work/backup-g-20200101_000000-1"; mkdir -p "$WK"; chmod 700 "$WK"; dd if=/dev/zero of="$WK/db.dump" bs=1048576 count=2 2>/dev/null
st | grep -E 'ATTENZIONE dati in chiaro: 1 cartelle .* [0-9]+ MB .*permessi non 700: 0' >/dev/null && ok "R17-1: 1 cartella work in chiaro segnalata con dimensione e permessi" || { st; ko "R17-1: work in chiaro non segnalato"; }
chmod 755 "$WK"; st | grep -q 'permessi non 700: 1' && ok "R17-1: permessi larghi (755) segnalati" || ko "R17-1: permessi non segnalati"
mkdir -p "$T/home/work/restore-g-20200101_000000-2"; st | grep -q 'ATTENZIONE dati in chiaro: 2 cartelle' && ok "R17-1: anche le cartelle restore-* sono contate" || ko "R17-1: restore-* non contate"
st | grep -q 'nessuna cancellazione automatica' && [ -f "$WK/db.dump" ] && ok "R17-1: la segnalazione non cancella nulla (file ancora presenti)" || ko "R17-1: messaggio/file"
# review round18 (1): data del backup nel FUTURO (anche di pochi minuti: confronto sul timestamp grezzo, non sulle ore intere) = avviso, mai "recente"
for off in "+30M" "+3d"; do printf '{"file":"x","time":"%s","offsite":false}\n' "$(date -v$off +%Y%m%d_%H%M%S)" > "$BKD/last_backup.json"
  st | grep -q 'ATTENZIONE backup: DATA FUTURA' && ok "R18: data backup nel futuro ($off) segnalata" || ko "R18: data backup nel futuro ($off) trattata come recente"; done
printf '{"file":"x","time":"%s","offsite":false}\n' "$(date -v-1M +%Y%m%d_%H%M%S)" > "$BKD/last_backup.json"
st | grep -qE 'ATTENZIONE backup: (DATA FUTURA|OBSOLETO|ASSENTE)' && ko "R18: backup di 1 minuto fa segnalato" || ok "R18: backup di 1 minuto fa non segnalato (nessun falso positivo)"
# review round18 (2): `du` che fallisce/non stampa nulla NON deve far terminare lo status: impossibilità di misura dichiarata, non nascosta
mkdir -p "$T/shimdu"; printf '#!/bin/sh\nexit 1\n' > "$T/shimdu/du"; chmod +x "$T/shimdu/du"
set +e; PATH="$T/shimdu:$PATH" "$RP/deploy/bg.sh" status > "$T/du.out" 2>"$T/du.err"; rc=$?; set -e
[ "$rc" = 0 ] && grep -q '^backup: ultimo ok' "$T/du.out" && ok "R18: du fallito: bg.sh status termina comunque con exit 0 e stampa le altre righe" || { cat "$T/du.err"; ko "R18: du fallito: status interrotto (rc=$rc)"; }
grep -q 'NON misurabile' "$T/du.out" && grep -q 'ATTENZIONE dati in chiaro: 2 cartelle' "$T/du.out" && ok "R18: du fallito: cartelle contate e dimensione dichiarata NON misurabile (non nascosta)" || { cat "$T/du.out"; ko "R18: impossibilità di misura non dichiarata"; }
# round19: BACKUP_MAX_AGE_HOURS non valido (abc, 1.5, negativo, 0, zeri iniziali, overflow) NON deve spegnere l'allarme: segnalato, default 36 h, nessun errore shell
printf '{"file":"x","time":"20200101_000000","offsite":false}\n' > "$BKD/last_backup.json"
for v in abc 1.5 -5 0 036 "1 2" 99999999999999999999 876001; do
  set +e; BACKUP_MAX_AGE_HOURS="$v" "$RP/deploy/bg.sh" status > "$T/mh.out" 2>"$T/mh.err"; rc=$?; set -e
  [ "$rc" = 0 ] && [ ! -s "$T/mh.err" ] && grep -q 'OBSOLETO.*soglia 36 h' "$T/mh.out" && grep -q "BACKUP_MAX_AGE_HOURS='.*' non valido.*default 36" "$T/mh.out" && ok "R19: BACKUP_MAX_AGE_HOURS='$v' invalido: segnalato, default 36 h, backup vecchio = OBSOLETO, nessun errore" || { cat "$T/mh.out" "$T/mh.err"; ko "R19: BACKUP_MAX_AGE_HOURS='$v' (rc=$rc)"; }
done
BACKUP_MAX_AGE_HOURS=876000 "$RP/deploy/bg.sh" status 2>&1 | grep -q 'non valido' && ko "R19: limite massimo 876000 rifiutato" || ok "R19: 876000 (limite massimo) accettato"
BACKUP_MAX_AGE_HOURS=5 "$RP/deploy/bg.sh" status 2>&1 | grep -q 'OBSOLETO.*soglia 5 h' && ok "R19: soglia valida 5 h applicata" || ko "R19: soglia valida ignorata"
# round19: `du` con output PARZIALE ma exit != 0 = misura NON disponibile (non il numero parziale), mai fatale
printf '#!/bin/sh\necho "123\t$2"\nexit 1\n' > "$T/shimdu/du"
set +e; PATH="$T/shimdu:$PATH" "$RP/deploy/bg.sh" status > "$T/du2.out" 2>"$T/du2.err"; rc=$?; set -e
[ "$rc" = 0 ] && [ ! -s "$T/du2.err" ] && grep -q 'NON misurabile per 2 cartelle' "$T/du2.out" && grep -q 'per almeno 0 MB' "$T/du2.out" && ok "R19: du parziale+exit!=0: misura NON disponibile (valore parziale scartato), exit 0" || { cat "$T/du2.out" "$T/du2.err"; ko "R19: du parziale trattato come misura valida (rc=$rc)"; }
# round20: `du` che stampa un numero con zeri iniziali (08/09 = ottale non valido in $((..))) o troppo lungo (overflow) = misura NON disponibile, mai errore; la PRESENZA delle cartelle è sempre dichiarata
for v in 08 007 99999999999999999999 1000000000000; do
  printf '#!/bin/sh\necho "%s\t$2"\nexit 0\n' "$v" > "$T/shimdu/du"
  set +e; PATH="$T/shimdu:$PATH" "$RP/deploy/bg.sh" status > "$T/du3.out" 2>"$T/du3.err"; rc=$?; set -e
  [ "$rc" = 0 ] && [ ! -s "$T/du3.err" ] && grep -q 'ATTENZIONE dati in chiaro: 2 cartelle' "$T/du3.out" && grep -q 'NON misurabile per 2 cartelle' "$T/du3.out" && ok "R20: du='$v': misura NON disponibile, presenza (2 cartelle) dichiarata, exit 0, nessun errore" || { cat "$T/du3.out" "$T/du3.err"; ko "R20: du='$v' (rc=$rc)"; }
done
for v in 0 4096 999999999999; do
  printf '#!/bin/sh\necho "%s\t$2"\nexit 0\n' "$v" > "$T/shimdu/du"
  PATH="$T/shimdu:$PATH" "$RP/deploy/bg.sh" status 2>&1 | grep -q 'NON misurabile' && ko "R20: du='$v' valido scartato" || ok "R20: du='$v' (numero valido) accettato come misura"
done
# R9-2/R9-3: `bg.sh logrotate` (copytruncate oltre BG_LOG_MAX_MB) con permessi 600; stato 700
mkdir -p "$RP/deploy/state/g"; L="$RP/deploy/state/g/blue.log"; dd if=/dev/zero of="$L" bs=1048576 count=2 2>/dev/null; chmod 644 "$L"
BG_LOG_MAX_MB=5 "$RP/deploy/bg.sh" logrotate >/dev/null 2>&1; [ ! -e "$L.1" ] && ok "logrotate: sotto soglia (2 MB < 5 MB) non ruota" || ko "ruotato sotto soglia"
BG_LOG_MAX_MB=1 "$RP/deploy/bg.sh" logrotate >"$T/lr.txt" 2>&1 || { cat "$T/lr.txt"; ko "logrotate"; }
[ "$(wc -c < "$L" | tr -d ' ')" = 0 ] && [ "$(wc -c < "$L.1" | tr -d ' ')" = 2097152 ] && ok "logrotate: file in corsa troncato, 2 MB in .1" || ko "logrotate contenuti"
echo riparte >> "$L"; [ "$(wc -c < "$L" | tr -d ' ')" = 8 ] && ok "dopo il troncamento lo slot (append) riparte da 0" || ko "append dopo truncate"
[ "$(stat -f %Lp "$L")" = 600 ] && [ "$(stat -f %Lp "$L.1")" = 600 ] && [ "$(stat -f %Lp "$RP/deploy/state/g")" = 700 ] && ok "R9-3: log 600 e directory di stato 700" || ko "permessi log"
"$RP/deploy/bg.sh" status 2>&1 | grep -q 'log slot (byte): blue=8' && ok "bg.sh status mostra la dimensione dei log" || ko "status log"
# WEB-A03: logrotate copre anche launchd-*.log (stdout/stderr di proxy e agenti) e i log di build in state/<env>
for n in launchd-proxy.log build.log; do dd if=/dev/zero of="$RP/deploy/state/g/$n" bs=1048576 count=2 2>/dev/null; chmod 644 "$RP/deploy/state/g/$n"; done
BG_LOG_MAX_MB=1 "$RP/deploy/bg.sh" logrotate >"$T/lr2.txt" 2>&1 || { cat "$T/lr2.txt"; ko "logrotate launchd"; }
[ "$(wc -c < "$RP/deploy/state/g/launchd-proxy.log" | tr -d ' ')" = 0 ] && [ "$(wc -c < "$RP/deploy/state/g/launchd-proxy.log.1" | tr -d ' ')" = 2097152 ] && [ "$(stat -f %Lp "$RP/deploy/state/g/launchd-proxy.log.1")" = 600 ] && [ -f "$RP/deploy/state/g/build.log.1" ] && ok "WEB-A03: logrotate ruota launchd-proxy.log e build.log (600, troncati)" || ko "logrotate launchd-*.log"
echo "GATE: OK ($T)"
