#!/bin/sh
# Blue-green locale. BG_ENV=<nome env> (default test). Comandi:
#   build | start <slot> <rel> | preview <rel> | switch | rollback | commit | stop <slot> | proxy | status
# Regole: il live non cambia se l'health check (DB+storage reali) fallisce; con rollback armato `preview` è rifiutato (usa `commit`);
# `rollback` rifiuta se lo slot non esegue più la release registrata; rifiuta release sotto SECURITY_EPOCH (letto da src/SECURITY_EPOCH DENTRO la release, BG_ALLOW_BELOW_EPOCH=1 solo per test).
# `stop` scrive want=stop: sotto launchd lo slot non viene rilanciato dopo il kill. `status` segnala backup falliti.
set -eu
. "$(dirname "$0")/lib.sh"
BG_ENV="${BG_ENV:-test}"; load_env "$BG_ENV"
case "$BG_ENV" in prod) dB=3301 dG=3302 dP=3300;; *) dB=3311 dG=3312 dP=3310;; esac
B=${BG_BLUE_PORT:-$dB}; G=${BG_GREEN_PORT:-$dG}; P=${BG_PROXY_PORT:-$dP}
S="$D/state/$BG_ENV"; R="$DEPLOY_HOME/releases/$BG_ENV"; mkdir -p "$S" "$R"; chmod 700 "$S" 2>/dev/null || true   # R9-3: stato e log non leggibili da altri utenti
EPOCH=$(cat "$D/SECURITY_EPOCH")
printf '{"blue":%s,"green":%s}' "$B" "$G" > "$S/ports.json"
port() { [ "$1" = blue ] && echo "$B" || echo "$G"; }
active() { cat "$S/active" 2>/dev/null || true; }
idle() { [ "$(active)" = blue ] && echo green || echo blue; }
rel_of() { cat "$S/$1.release" 2>/dev/null || true; }
lab() { echo "ch.assuml.$BG_ENV.$1"; }
managed() { launchctl print "gui/$(id -u)/$(lab "$1")" >/dev/null 2>&1; }
alive() { [ -s "$S/$1.pid" ] && kill -0 "$(cat "$S/$1.pid")" 2>/dev/null; }
check_epoch() { epoch_ok "$R/$1"; }
health() { # porta: DB + storage reali (/api/health) e pagine
  body=$(curl -s -m 4 "http://127.0.0.1:$1/api/health" || true)
  case "$body" in *'"ok":true'*) ;; *) echo "health KO /api/health: $body"; return 1;; esac
  for p in / /accedi; do
    c=$(curl -s -o /dev/null -m 4 -w '%{http_code}' "http://127.0.0.1:$1$p" || true); [ "$c" = 200 ] || { echo "health KO $p=$c"; return 1; }
  done
}
stop() { # slot; il live non si ferma senza BG_FORCE=1
  [ "$(active)" = "$1" ] && [ "${BG_FORCE:-}" != 1 ] && { echo "slot $1 è il live: usa BG_FORCE=1"; return 1; }
  echo stop > "$S/$1.want"
  alive "$1" && { kill "$(cat "$S/$1.pid")"; : > "$S/$1.pid"; }; true
}
start() { # slot release
  [ -d "$R/$2" ] || { echo "release $2 inesistente"; return 1; }
  [ -f "$R/$2/.build-ok" ] || { echo "release $2 incompleta (manca .build-ok: build non terminata)"; return 1; }
  check_epoch "$2" || return 1
  stop "$1" || return 1
  echo "$2" > "$S/$1.release"; echo run > "$S/$1.want"
  if managed "$1"; then launchctl kickstart -k "gui/$(id -u)/$(lab "$1")"
  else rotate_log "$S/$1.log"; ( umask 077; touch "$S/$1.log" ); chmod 600 "$S/$1.log"; nohup "$D/run-slot.sh" "$BG_ENV" "$R/$2" "$(port "$1")" >> "$S/$1.log" 2>&1 & echo $! > "$S/$1.pid"; fi
  # attesa con scadenza totale (BG_START_TIMEOUT, default 45s), uscita immediata se il processo è già morto, avanzamento su stderr
  deadline=$(( $(date +%s) + ${BG_START_TIMEOUT:-45} )); n=0
  until health "$(port "$1")" >/dev/null 2>&1; do
    if ! managed "$1" && ! alive "$1"; then echo "slot $1 terminato subito:"; tail -3 "$S/$1.log" 2>/dev/null; return 1; fi
    if [ "$(date +%s)" -ge "$deadline" ]; then echo "slot $1 non sano entro ${BG_START_TIMEOUT:-45}s"; health "$(port "$1")" || true; tail -3 "$S/$1.log" 2>/dev/null; return 1; fi
    n=$((n+1)); [ $((n % 8)) = 0 ] && echo "  attendo health dello slot $1 ..." >&2
    sleep 1
  done
  echo "slot $1 su 127.0.0.1:$(port "$1") release $2"
}
relsync() { rsync -a $1 --exclude node_modules --exclude .next --exclude .git --exclude deploy --exclude '*_pre-modification*' --exclude '*.bak' --include '.env.example' --exclude '.env*' --exclude '/x_*' --exclude 'client_secret*.json' --exclude /.claude --exclude /.impeccable --exclude /PRODUCT.md --exclude /DESIGN.md --exclude /handoff.md --exclude /status.md --exclude /ARCHITECTURE.md --exclude /README.md --exclude /CLAUDE.md --exclude /AGENTS.md --exclude /docker-compose.yml --exclude /tests "$D/../" "$2"; }
armed() { [ -s "$S/previous" ]; }   # file vuoto = disarmato (nessun file viene cancellato)
case "${1:-status}" in
  build) # controlli PRIMA di creare qualsiasi directory (nessuna release parziale per un rifiuto); la release è utilizzabile solo con il marcatore .build-ok scritto alla fine
    # gate "release = commit": src/SECURITY_EPOCH in HEAD e TUTTI i file che finiscono nella release (elenco reale di rsync, dry-run, ignorati compresi) presenti in HEAD e identici a HEAD:
    # niente file nuovi/ignorati, modifiche, staging o cancellazioni nel codice (*pre-modification*, *.bak, node_modules, deploy, .env*, docs interni sono esclusi da rsync). Senza BG_REQUIRE_COMMITTED=1 resta un AVVISO.
    why=; GR="$D/.."; GT=$(mktemp -d "${TMPDIR:-/tmp}/bggate.XXXXXX")   # directory temporanea lasciata (nessuna cancellazione)
    relsync "-n -8 --out-format=%n" "$GT/dest/" > "$GT/rsync.txt" || { echo "build rifiutata: rsync dell'elenco dei file fallito (nessuna release creata)" >&2; exit 1; }   # elenco REALE dei file della release
    grep -v '/$' "$GT/rsync.txt" | LC_ALL=C sort > "$GT/inc.txt" || true
    [ -s "$GT/inc.txt" ] || { echo "build rifiutata: elenco dei file della release vuoto (nessuna release creata)" >&2; exit 1; }
    git -C "$GR" cat-file -e HEAD:src/SECURITY_EPOCH 2>/dev/null || why="src/SECURITY_EPOCH non è in HEAD (non committato)"
    if [ -z "$why" ]; then
      git -C "$GR" ls-tree -r -z --name-only HEAD | tr '\0' '\n' | LC_ALL=C sort > "$GT/head.txt"   # -z: nessun quoting git di spazi/apostrofi/non-ASCII (stesso formato di rsync)
      git -C "$GR" diff HEAD -z --name-only | tr '\0' '\n' | LC_ALL=C sort > "$GT/diff.txt"
      extra=$(LC_ALL=C comm -23 "$GT/inc.txt" "$GT/head.txt" | head -3 | tr '\n' ' '); chg=$(LC_ALL=C comm -12 "$GT/inc.txt" "$GT/diff.txt" | head -3 | tr '\n' ' ')
      del=$(git -C "$GR" diff HEAD --diff-filter=D --name-only -- src prisma package.json package-lock.json next.config.js ':(exclude,glob)**/*pre-modification*' 2>/dev/null | head -3 | tr '\n' ' ')
      [ -z "$extra" ] || why="file nella release non presenti in HEAD (nuovi o ignorati): $extra"
      [ -n "$why" ] || [ -z "$chg" ] || why="file nella release diversi da HEAD: $chg"
      [ -n "$why" ] || [ -z "$del" ] || why="file di HEAD cancellati nel working tree: $del"
      # CONTENUTI reali: `git diff` non vede assume-unchanged/skip-worktree. Ogni file della release deve avere lo STESSO blob di HEAD (hash-object sul file vs oggetto di HEAD)
      [ -n "$why" ] || { sed 's/^/HEAD:/' "$GT/inc.txt" | git -C "$GR" cat-file --batch-check='%(objectname)' > "$GT/head.oid" 2>/dev/null; (cd "$GR" && git hash-object --stdin-paths < "$GT/inc.txt") > "$GT/src.oid" 2>/dev/null || true
        cmp -s "$GT/head.oid" "$GT/src.oid" || why="contenuto di file della release diverso da HEAD (anche con assume-unchanged/skip-worktree): $(paste "$GT/inc.txt" "$GT/head.oid" "$GT/src.oid" | awk -F'\t' '$2!=$3{print $1}' | head -3 | tr '\n' ' ')"; }
    fi
    [ -z "$why" ] || { echo "AVVISO: $why; la release non coincide con un commit. BG_REQUIRE_COMMITTED=1 lo rende bloccante" >&2; [ "${BG_REQUIRE_COMMITTED:-}" != 1 ] || { echo "build rifiutata (BG_REQUIRE_COMMITTED=1): nessuna release creata" >&2; exit 1; }; }
    epoch_ok "$D/.." || { echo "build rifiutata: il sorgente non porta src/SECURITY_EPOCH >= soglia (nessuna release creata)" >&2; exit 1; }
    # hash dello STESSO elenco (inc.txt) del gate, nomi separati da NUL (spazi/apostrofi non spezzano né escludono file); un file illeggibile = build rifiutata, nessuna release creata
    (cd "$GR" && tr '\n' '\0' < "$GT/inc.txt" | xargs -0 shasum > "$GT/sums.txt") || { echo "build rifiutata: impossibile calcolare l'hash di tutti i file della release (nessuna release creata)" >&2; exit 1; }
    h=$(shasum < "$GT/sums.txt" | cut -c1-8)
    id=$(date +%Y%m%d_%H%M%S)-$(git -C "$D/.." rev-parse --short HEAD)-$h; mkdir "$R/$id" 2>/dev/null || { echo "build rifiutata: la release $id esiste già (stesso secondo e stesso contenuto): una release esistente non viene mai riscritta, riprova" >&2; exit 1; }
    relsync "" "$R/$id/"
    # R3-2: l'elenco REALE dei file della copia deve essere IDENTICO a quello hashato (un file comparso o sparito tra dry-run e copia non entra senza hash)
    (cd "$R/$id" && find . ! -type d | sed 's#^\./##' | LC_ALL=C sort) > "$GT/copy.txt"; cmp -s "$GT/inc.txt" "$GT/copy.txt" || { echo "build rifiutata: la copia contiene file diversi dall'elenco hashato (file comparso o sparito tra dry-run e copia); $R/$id è INCOMPLETA (senza .build-ok, rimuoverla a mano)" >&2; exit 1; }
    # TOCTOU: la COPIA deve avere gli stessi hash calcolati sul sorgente prima della copia (e, con BG_REQUIRE_COMMITTED=1, gli stessi blob di HEAD); altrimenti niente .build-ok
    (cd "$R/$id" && tr '\n' '\0' < "$GT/inc.txt" | xargs -0 shasum > "$GT/sums2.txt") && cmp -s "$GT/sums.txt" "$GT/sums2.txt" || { echo "build rifiutata: i file sono cambiati tra hash e copia; $R/$id è INCOMPLETA (senza .build-ok, rimuoverla a mano)" >&2; exit 1; }
    [ "${BG_REQUIRE_COMMITTED:-}" != 1 ] || { (cd "$R/$id" && git hash-object --stdin-paths < "$GT/inc.txt") | cmp -s - "$GT/head.oid" || { echo "build rifiutata: la copia non coincide con i blob di HEAD; $R/$id è INCOMPLETA (senza .build-ok, rimuoverla a mano)" >&2; exit 1; }; }
    (cd "$R/$id" && npm ci --no-audit --no-fund >/dev/null 2>&1 && npx prisma generate >/dev/null 2>&1 && npm run build >/dev/null 2>&1) || { echo "build fallita: $R/$id è INCOMPLETA (senza .build-ok, non avviabile; rimuoverla a mano)" >&2; exit 1; }
    echo ok > "$R/$id/.build-ok"
    echo "$id" ;;
  start) start "$2" "$3" ;;
  preview) t=$(idle)
    armed && [ "$t" = "$(cat "$S/previous")" ] && { echo "rollback armato su $t ($(cat "$S/previous.release")): 'commit' per liberarlo, o 'rollback'. preview rifiutato"; exit 1; }
    start "$t" "$2" ;;
  switch) t=$(idle); alive "$t" || { echo "slot $t non avviato"; exit 1; }
    check_epoch "$(rel_of "$t")" || exit 1
    health "$(port "$t")" || { echo "switch annullato, live invariato ($(active))"; exit 1; }
    if [ -n "$(active)" ]; then echo "$(active)" > "$S/previous"; rel_of "$(active)" > "$S/previous.release"; fi
    echo "$t" > "$S/active.tmp" && mv "$S/active.tmp" "$S/active"; echo "live: $t ($(rel_of "$t"))" ;;
  commit) : > "$S/previous"; : > "$S/previous.release"; echo "rollback disarmato: lo slot inattivo è libero per preview" ;;
  rollback) armed || { echo "nessun rollback armato"; exit 1; }
    pv=$(cat "$S/previous"); want=$(cat "$S/previous.release")
    [ "$(rel_of "$pv")" = "$want" ] || { echo "rollback rifiutato: slot $pv esegue $(rel_of "$pv"), atteso $want"; exit 1; }
    alive "$pv" || { echo "slot $pv non attivo, rollback annullato"; exit 1; }
    check_epoch "$want" || exit 1
    health "$(port "$pv")" || { echo "rollback annullato, live invariato"; exit 1; }
    cur=$(active); echo "$cur" > "$S/previous"; rel_of "$cur" > "$S/previous.release"
    echo "$pv" > "$S/active.tmp" && mv "$S/active.tmp" "$S/active"; echo "live: $pv ($want)" ;;
  logrotate) for f in "$S"/*.log; do copytruncate_log "$f" "${BG_LOG_MAX_MB:-20}"; done; node --env-file="$D/env/$BG_ENV.env" "$D/retention.mjs" --apply || echo "retention: ERRORE (vedi sopra); la rotazione dei log è comunque fatta" ;;   # retention 30 giorni (privacy): ricevute, backup, log ruotati   # tutti i *.log di state/<env> (slot, launchd-*.log del proxy/stack/slot, build) oltre BG_LOG_MAX_MB (default 20); pianificato da `launchd.sh install` (agente logrotate, ogni giorno 04:15)
  stop) stop "$2" ;;
  proxy) STATE_DIR="$S" PROXY_PORT=$P exec node "$D/proxy.mjs" ;;
  status) echo "env=$BG_ENV active=$(active) ($(rel_of "$(active)")) previous=$(cat "$S/previous" 2>/dev/null || echo -) ($(cat "$S/previous.release" 2>/dev/null || echo -)) epoch=$EPOCH"
    for s in blue green; do alive $s && echo "$s: up :$(port $s) release=$(rel_of $s)" || echo "$s: down"; done
    sz() { [ -f "$1" ] && wc -c < "$1" | tr -d ' ' || echo 0; }   # log assente (slot mai avviato) = 0, senza errori su stderr
    echo "log slot (byte): blue=$(sz "$S/blue.log") green=$(sz "$S/green.log")"
    backup_health "$BG_ENV" || true; monitor_report "$BG_ENV"   # A06-02: stessa logica del monitor attivo (lib.sh): assente/obsoleto/data futura/fallito + battito del monitor
    plaintext_work_report "$BG_ENV"; stage_orphans_report ;;   # R17-1: dati in chiaro in work/ (sola lettura)
  *) echo "uso: bg.sh logrotate|build|start <slot> <rel>|preview <rel>|switch|rollback|commit|stop <slot>|proxy|status"; exit 2 ;;
esac
