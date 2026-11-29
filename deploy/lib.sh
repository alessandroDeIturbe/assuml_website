# Libreria condivisa: `. deploy/lib.sh; load_env <nome>` carica deploy/env/<nome>.env e definisce dc, URL DB, DEPLOY_HOME.
D="$(cd "$(dirname "${BASH_SOURCE:-$0}")" && pwd)"
DEPLOY_HOME="${ASSUML_DEPLOY_HOME:-$HOME/.assuml-deploy}"
die() { echo "ERRORE: $*" >&2; exit 1; }
check_envname() { case "$1" in ''|-*|*[!a-z0-9_-]*) echo "ERRORE: nome ambiente '$(printf %.30s "$1" | tr -cd '[:print:]')' non valido (solo a-z 0-9 _ -)" >&2; exit 2;; esac; }
load_env() {
  ENVN=$1   # A06-03 input: il nome finisce in percorsi, etichette launchd e XML; solo [a-z0-9_-], non inizia con '-'
  check_envname "$ENVN"
  ENVF="$D/env/$ENVN.env"; [ -f "$ENVF" ] || die "manca $ENVF"
  set -a; . "$ENVF"; set +a
  ADMIN_DB_URL="postgresql://$POSTGRES_USER:$POSTGRES_PASSWORD@127.0.0.1:$PG_PORT/${DB_NAME:-$POSTGRES_DB}"
  if [ -n "${APP_DB_USER:-}" ]; then APP_DB_URL="postgresql://$APP_DB_USER:$APP_DB_PASSWORD@127.0.0.1:$PG_PORT/${DB_NAME:-$POSTGRES_DB}"; else APP_DB_URL=$ADMIN_DB_URL; fi
}
dc() {
  # STORAGE=minio: MinIO al posto di SeaweedFS (compose.minio.yml, volume minio_data; s3_data resta intatto). Altrimenti SeaweedFS con override facoltativi:
  # identità S3 separate (S3_CONFIG) e console del filer su 127.0.0.1 (STORAGE_CONSOLE_PORT, compose.console.yml)
  if [ "${STORAGE:-}" = minio ]; then set -- -f "$D/compose.minio.yml" "$@"
  else
    case "${STORAGE_CONSOLE_PORT:-}" in '') ;; *[!0-9]*) die "STORAGE_CONSOLE_PORT non numerico";; *) set -- -f "$D/compose.console.yml" "$@";; esac
    if [ -n "${S3_CONFIG:-}" ]; then set -- -f "$D/compose.s3auth.yml" "$@"; fi
  fi
  docker compose --env-file "$ENVF" -f "$D/compose.yml" "$@"
}
NODE_DIR="${NODE_DIR:-/opt/homebrew/opt/node@22/bin}"; export PATH="$NODE_DIR:$PATH"
# SECURITY_EPOCH: la release porta il PROPRIO epoch nel codice sorgente (src/SECURITY_EPOCH, tracciato con il codice); la soglia minima è deploy/SECURITY_EPOCH.
# Un checkout vecchio non ha (o ha un valore più basso) src/SECURITY_EPOCH: nessun timbro dello strumento può "ripulirlo". Override solo test: BG_ALLOW_BELOW_EPOCH=1.
epoch_ok() { # <dir release>
  e=$(cat "$1/src/SECURITY_EPOCH" 2>/dev/null || echo 0); min=$(cat "$D/SECURITY_EPOCH")
  case "$e" in ''|*[!0-9]*) e=0;; esac
  [ "$e" -ge "$min" ] || [ "${BG_ALLOW_BELOW_EPOCH:-}" = 1 ] || { echo "release $(basename "$1") sotto SECURITY_EPOCH ($e < $min): rifiutata"; return 1; }
}
# readiness VERA (non TCP) e in sola lettura: Postgres risponde e lo storage serve una richiesta S3 autenticata (deploy/ready.mjs) (un container in restart loop dietro il proxy di Docker accetta TCP ma non risponde).
ready_once() { dc exec -T db pg_isready -U "$POSTGRES_USER" >/dev/null 2>&1 && node --env-file="$ENVF" "$D/ready.mjs" >/dev/null 2>&1; }   # SOLA LETTURA: non crea bucket
wait_ready() { i=0; until ready_once; do i=$((i+1)); [ $i -gt "${1:-60}" ] && return 1; sleep 2; done; }
# S3_CONFIG (relativo a deploy/) deve essere un file sotto $HOME: Colima condivide con la VM solo $HOME, altrimenti Docker crea una DIRECTORY e lo storage cade in loop.
check_s3cfg() {
  [ -z "${S3_CONFIG:-}" ] && return 0
  case "$S3_CONFIG" in /*) p=$S3_CONFIG;; *) p="$D/${S3_CONFIG#./}";; esac
  [ -f "$p" ] || die "S3_CONFIG $p non è un file (se è una directory, Docker l'ha creata: percorso fuori da \$HOME?)"
  case "$(cd "$(dirname "$p")" && pwd -P)" in "$(cd "$HOME" && pwd -P)"/*) ;; *) die "S3_CONFIG $p è fuori da \$HOME: Colima non lo monta. Sposta il progetto sotto \$HOME";; esac
}
# rotazione log: <file> -> .1 -> .2 -> .3 (3 generazioni); la generazione più vecchia viene SOVRASCRITTA (unica perdita di dati di log, per costruzione). Non fa nulla se il file è assente o vuoto.
# R9-3: i log sono creati e mantenuti con permessi 600 (umask 077), niente lettura da altri utenti del Mac.
_shift_logs() { for i in 2 1; do [ -f "$1.$i" ] && mv -f "$1.$i" "$1.$((i+1))"; done; true; }
rotate_log() { [ -s "$1" ] || return 0; _shift_logs "$1"; mv -f "$1" "$1.1"; ( umask 077; : > "$1" ); chmod 600 "$1" "$1".[123] 2>/dev/null || true; }
# R17-1: backup.sh/restore-test.sh lasciano in $DEPLOY_HOME/work cartelle con dump DB e file NON cifrati (mai cancellate dagli script). Sola lettura: stampa quantità, dimensione, permessi e rischio. Uso: plaintext_work_report <env>
plaintext_work_report() {
  _w="$DEPLOY_HOME/work"; _n=0; _kb=0; _bad=0; _unk=0
  for _d in "$_w"/backup-"$1"-* "$_w"/restore-"$1"-* "$_w"/restoretest-"$1"-*; do
    [ -d "$_d" ] || continue
    _n=$((_n+1)); _s=
    if _o=$(du -sk "$_d" 2>/dev/null); then _s=${_o%%[!0-9]*}; fi   # round19: du con output parziale ma exit != 0 = misura NON disponibile (nessuna pipe: l'exit di du non si perde dietro cut)
    case "$_s" in ''|*[!0-9]*|0?*|?????????????*) _unk=$((_unk+1));;   # round20: zeri iniziali (08 = ottale non valido) o > 12 cifre (overflow) = NON misurabile
    *) _kb=$((_kb + _s));; esac
    [ "$(stat -f %Lp "$_d" 2>/dev/null)" = 700 ] || _bad=$((_bad+1))             # permessi illeggibili = non 700 (fail-safe)
  done
  [ "$_n" -gt 0 ] || { echo "work in chiaro: nessuno"; return 0; }
  _fv=$(fdesetup status 2>/dev/null | head -1 | sed 's/^FileVault is //; s/\.$//'); _wm=${BACKUP_WORK_WARN_DIRS:-3}
  _sz="per $(( (_kb + 1023) / 1024 )) MB"; [ "$_unk" = 0 ] || _sz="per almeno $(( (_kb + 1023) / 1024 )) MB (dimensione NON misurabile per $_unk cartelle: du fallito o permessi insufficienti: il totale reale può essere maggiore)"
  echo "ATTENZIONE dati in chiaro: $_n cartelle work (backup-/restore-/restoretest-) $_sz in $_w; permessi non 700: $_bad; FileVault: ${_fv:-sconosciuto}. Contengono dump del DB e file NON cifrati (rischio: lettura da chi accede al disco/account, anche dopo il backup cifrato); nessuna cancellazione automatica: rimuovere a mano dopo la verifica."
  [ "$_n" -le "$_wm" ] || echo "ATTENZIONE dati in chiaro: $_n cartelle > soglia BACKUP_WORK_WARN_DIRS=$_wm: l'accumulo cresce a ogni backup/restore (lo scheduler giornaliero ne crea una al giorno)."
  return 0
}
# rotazione "copytruncate" per un file tenuto aperto in append da uno slot in corsa (>> in launch-slot.sh/bg.sh): copia in .1 e tronca; solo se supera <MB>.
copytruncate_log() { [ -f "$1" ] && [ "$(wc -c < "$1" | tr -d ' ')" -gt $(( ${2:-20} * 1048576 )) ] || return 0; _shift_logs "$1"; ( umask 077; cp -p "$1" "$1.1" ); : > "$1"; chmod 600 "$1" "$1.1" 2>/dev/null || true; echo "log ruotato: $(basename "$1")"; }
# ---- A06 (round 22) ----
# input numerico: intero decimale senza segno/zeri iniziali, max 9 cifre, nel range. Uso: num_ok <val> <min> <max>
num_ok() { case "$1" in ''|*[!0-9]*|0?*|??????????*) return 1;; esac; [ "$1" -ge "$2" ] && [ "$1" -le "$3" ]; }
# checksum FAIL-CLOSED: <file>.sha256 deve esistere e contenere ESATTAMENTE "<sha256 del file>  <nome del file>" (un sha256 valido di un ALTRO file, o assente, è un rifiuto). Uso: sha_ok <file>
sha_ok() {
  [ -f "$1.sha256" ] || { echo "manca $(basename "$1").sha256"; return 1; }
  [ "$(cat "$1.sha256")" = "$(shasum -a 256 < "$1" | cut -d' ' -f1)  $(basename "$1")" ] || { echo "checksum sha256 non valido"; return 1; }
}
# LOCK del sistema operativo (flock(2), perl di sistema) SENZA re-exec e SENZA fiducia in variabili d'ambiente: la shell apre il file di lock sul proprio fd 9 e perl prende il flock su QUELLO stesso fd
# (stessa open file description: il lock resta alla shell quando perl esce). Possesso = fd 9 della shell stessa. Il file non è mai cancellato né spostato; il kernel rilascia alla morte dell'ULTIMO processo che tiene l'fd 9
# (anche kill -9); i figli lo ereditano (un figlio orfano vivo TIENE il lock: voluto). Esiti DISTINTI e non confondibili con l'exit di un figlio (nessun comando figlio è coinvolto): 0 preso, 75 occupato, 2 file di lock non apribile, 3 errore flock, altro (es. 127) = perl assente/guasto.
# Uso: lock_acquire <file>  (in caso di esito != 0 l'fd 9 è chiuso)
lock_acquire() {
  # fd 9 GIÀ aperto e già sul file di lock (ereditato dallo scheduler che ha lanciato questo script): se è lo stesso file (stessa inode) vale il possesso di quell'fd; se è un altro file = errore (5). fd 9 non aperto = si apre qui.
  perl -e 'use Fcntl qw(:flock); open(my $f,"<&=",9) or exit 4; my @a=stat($f); my @b=stat($ARGV[0]); exit 5 unless @b && $a[0]==$b[0] && $a[1]==$b[1]; flock($f,LOCK_EX|LOCK_NB) or exit($!{EWOULDBLOCK} ? 75 : 3); exit 0' "$1" 2>/dev/null; _lr=$?
  [ "$_lr" = 4 ] || return "$_lr"
  # round 26 (QA): directory dello stato 700 e file di lock 600 INDIPENDENTI dall'umask del chiamante (un altro utente locale non può aprire il file e tenere il flock, né listare la directory)
  ( umask 077; mkdir -p "$(dirname "$1")" ) 2>/dev/null; chmod 700 "$(dirname "$1")" 2>/dev/null || true
  ( umask 077; : >> "$1" ) 2>/dev/null || return 2; chmod 600 "$1" 2>/dev/null || true          # aprire male un file con `exec 9>>` farebbe uscire la shell senza traccia: prima si verifica, poi si apre
  exec 9>>"$1"
  perl -e 'use Fcntl qw(:flock); open(my $f,"<&=",9) or exit 2; flock($f,LOCK_EX|LOCK_NB) or exit($!{EWOULDBLOCK} ? 75 : 3); exit 0'; _lr=$?
  [ "$_lr" = 0 ] || exec 9>&-
  return "$_lr"
}
# file di lock COMUNE a scheduler e backup manuale (due backup dello stesso ambiente non si sovrappongono mai). Uso: backup_lock_file <env>
backup_lock_file() { echo "$D/state/$1/backup-scheduled.flock"; }
# verifica di un backup (permessi 600, .sha256 legato al file, autenticità GCM): stampa il motivo e ritorna 4 se non valido; nessun file scritto
backup_verify() {
  f=$1
  [ -f "$f" ] && [ -s "$f" ] || { echo "file assente o vuoto"; return 4; }
  [ "$(stat -f %Lp "$f")" = 600 ] || { echo "permessi diversi da 600"; return 4; }
  _m=$(sha_ok "$f") || { echo "$_m"; return 4; }
  node "$D/seal.mjs" chk "$f" - "$D/env/backup.key" >/dev/null 2>&1 || { echo "backup non autentico o corrotto (GCM)"; return 4; }
}
# A06-03 (round 25): `last_backup.json` è scritto SOLO DOPO la verifica (tmp + mv atomico): un backup non verificato, o uno scheduler ucciso (kill -9) prima della propria verifica, non diventa mai "ultimo ok". Uso: publish_backup <file> <T> <offsite> <dir>
publish_backup() {
  _m=$(backup_verify "$1") || { echo "backup NON pubblicato come ultimo ok: $_m" >&2; return 4; }
  printf '{"file":"%s","time":"%s","offsite":%s}\n' "$(basename "$1")" "$2" "$3" > "$4/last_backup.json.tmp.$$" && mv "$4/last_backup.json.tmp.$$" "$4/last_backup.json"
}
# validazione parametro numerico condivisa (scheduler, monitor, launchd): variabile assente/vuota = ok; altrimenti intero senza zeri iniziali nel range. Uso: param_ok <NOME> <min> <max>
param_ok() { eval "_v=\${$1:-}"; [ -z "$_v" ] || num_ok "$_v" "$2" "$3" || { echo "$1='$(printf %.20s "$_v" | tr -cd '[:print:]')' non valido (intero $2-$3, senza zeri iniziali)"; return 1; }; }
# A06-01: staging in RAM (RIDUZIONE del rischio, NON una garanzia di assenza di tracce). Il materiale in chiaro (dump DB, file, tar) vive in un volume HFS+ su disco RAM (hdiutil ram://), case-sensitive, 700, che sparisce al detach:
# lo script non crea alcuna cartella in chiaro persistente. Ma le pagine di RAM possono finire nello swap e, in ibernazione/safe sleep, nell'immagine di sleep su disco: con FileVault Off non c'è cifratura a riposo (rischio residuo da accettare o da chiudere attivando FileVault).
# Fail-closed: se il disco RAM non si crea, errore (nessun ripiego silenzioso su disco). BACKUP_STAGE_MB (64-65536, default 2048; serve ~2x i dati) ; BACKUP_STAGE=disk = vecchio comportamento, esplicito e con avviso.
# Un kill -9 lascia il disco RAM allocato (solo memoria, nessun file) fino al riavvio o a `hdiutil detach`. Uso: stage_open <nome>  -> STAGE_MP, STAGE_DEV ; stage_close
stage_open() {
  _mb=${BACKUP_STAGE_MB:-2048}; num_ok "$_mb" 64 65536 || { echo "ERRORE: BACKUP_STAGE_MB='$(printf %.20s "$_mb" | tr -cd '[:print:]')' non valido (intero 64-65536)" >&2; return 2; }
  STAGE_MP="$DEPLOY_HOME/work/$1"; STAGE_DEV=; mkdir -p "$DEPLOY_HOME/work"; chmod 700 "$DEPLOY_HOME/work"; mkdir "$STAGE_MP" && chmod 700 "$STAGE_MP" || return 1
  [ "${BACKUP_STAGE:-ram}" != disk ] || { echo "ATTENZIONE: BACKUP_STAGE=disk: dati in chiaro su DISCO in $STAGE_MP (nessuna cancellazione automatica)" >&2; return 0; }
  STAGE_DEV=$(hdiutil attach -nomount "ram://$((_mb * 2048))" 2>/dev/null | awk 'NR==1{print $1}')
  if [ -n "$STAGE_DEV" ] && newfs_hfs -s -v assuml-stage "$STAGE_DEV" >/dev/null 2>&1 && mount -t hfs -o nobrowse "$STAGE_DEV" "$STAGE_MP" 2>/dev/null && chmod 700 "$STAGE_MP"; then return 0; fi
  echo "ERRORE: staging RAM non creato (nessun ripiego su disco; BACKUP_STAGE=disk lo consente esplicitamente)" >&2; stage_close; return 1
}
stage_close() {
  [ -n "${STAGE_DEV:-}" ] || return 0
  umount "$STAGE_MP" 2>/dev/null || umount -f "$STAGE_MP" 2>/dev/null || true
  hdiutil detach "$STAGE_DEV" >/dev/null 2>&1 || hdiutil detach -force "$STAGE_DEV" >/dev/null 2>&1 || echo "AVVISO: disco RAM $STAGE_DEV non rilasciato (solo memoria, nessun file su disco): hdiutil detach $STAGE_DEV" >&2
  rmdir "$STAGE_MP" 2>/dev/null || true; STAGE_DEV=
}
# A06-02: salute del backup (assente / obsoleto / data futura / ultimo tentativo fallito). Stampa le righe di `bg.sh status`; ritorna 1 se c'è almeno un ATTENZIONE. Uso: backup_health <env>
backup_health() {
  _bk="$DEPLOY_HOME/backups/$1"; _al=0; _ft=$(sed -n 's/^time=//p' "$_bk/last_failure.txt" 2>/dev/null || true); _ot=$(sed -n 's/.*"time":"\([^"]*\)".*/\1/p' "$_bk/last_backup.json" 2>/dev/null || true)
  if [ -n "$_ft" ] && { [ "$_ft" \> "${_ot:-0}" ] || [ "$_ft" = "${_ot:-0}" ]; }; then _al=1; echo "ATTENZIONE backup: ULTIMO TENTATIVO FALLITO $_ft ($(sed -n 's/^reason=//p' "$_bk/last_failure.txt")); ultimo ok: ${_ot:-mai}"; else echo "backup: ultimo ok ${_ot:-mai}"; fi
  # R17-2: backup ASSENTE o OBSOLETO (soglia BACKUP_MAX_AGE_HOURS, default 36 h = backup giornaliero + margine); data non valida = obsoleto (fail-safe)
  # round19: soglia = intero 1..876000 (100 anni) senza zeri iniziali/segni/decimali; altro = segnalato e default 36 (mai errore aritmetico che spegne l'allarme)
  _mx=${BACKUP_MAX_AGE_HOURS:-36}
  num_ok "$_mx" 1 876000 || { echo "ATTENZIONE backup: BACKUP_MAX_AGE_HOURS='$(printf %.20s "$_mx" | tr -cd '[:print:]')' non valido (serve un intero 1-876000): uso il default 36 h"; _mx=36; }
  if [ -z "${_ot:-}" ]; then _al=1; echo "ATTENZIONE backup: ASSENTE (nessun backup riuscito registrato in $_bk)"
  else _os=$(LC_ALL=C date -j -f %Y%m%d_%H%M%S "$_ot" +%s 2>/dev/null || echo 0); _dl=$(( $(date +%s) - _os )); _ag=$(( _dl / 3600 ))
    # round18: confronto sul timestamp GREZZO (secondi): una data futura, anche di pochi minuti, non è "recente" (l'età in ore intere la nasconderebbe)
    if [ "$_dl" -lt 0 ]; then _al=1; echo "ATTENZIONE backup: DATA FUTURA (ultimo ok $_ot è $(( (-_dl + 59) / 60 )) min nel futuro: orologio errato o registro manomesso; NON è un backup recente)"
    elif [ "$_ag" -gt "$_mx" ]; then _al=1; echo "ATTENZIONE backup: OBSOLETO (ultimo ok $_ot, $_ag h fa > soglia ${_mx} h; BACKUP_MAX_AGE_HOURS)"; fi; fi
  return $_al
}
# battito del monitor attivo (deploy/backup-monitor.sh, agente launchd `monitor`): assente o più vecchio di 90 min = monitor NON ATTIVO (agente non installato, morto, Mac spento o in sleep).
monitor_report() {
  _hb=$(cat "$D/state/$1/backup-monitor.last" 2>/dev/null || true); case "$_hb" in ''|*[!0-9]*) _hb=0;; esac
  if [ "$_hb" -gt 0 ] && [ $(( $(date +%s) - _hb )) -le 5400 ] && [ $(( $(date +%s) - _hb )) -ge -300 ]; then echo "monitor backup: ultimo controllo $(date -r "$_hb" '+%Y-%m-%d %H:%M:%S')"
  else echo "ATTENZIONE monitor backup: NON ATTIVO (ultimo controllo: $( [ "$_hb" -gt 0 ] && date -r "$_hb" '+%Y-%m-%d %H:%M:%S' || echo mai )): nessun allarme attivo, solo \`bg.sh status\`; installa con BACKUP_AGENT=1 launchd.sh install"; fi
}
# dischi RAM di staging ORFANI: volumi montati sotto $DEPLOY_HOME/work/stage-<backup|restore>-<env>-<YYYYMMDD_HHMMSS>-<pid>. NON orfano solo se il pid esiste, il suo comando contiene backup/restore E il processo è nato
# PRIMA/al più tardi all'istante <T> del nome (un pid riusato da un processo nato dopo non vale); nome non conforme = non verificabile = segnalato. Parser sul mount per intero (percorsi con spazi).
# SOLA LETTURA: segnala, non smonta nulla (né i nostri né, mai, quelli altrui: si guardano solo i mount di QUESTO DEPLOY_HOME). Limite: un disco RAM creato ma mai montato non è riconoscibile da qui (`hdiutil info`). Uso: stage_orphans_report
stage_orphans_report() {
  # mount stampa percorsi normalizzati (/private/var…, niente '//'): confrontare con DEPLOY_HOME risolto, altrimenti i dischi orfani non sarebbero mai visti
  _dh=$(cd "$DEPLOY_HOME" 2>/dev/null && pwd -P || printf %s "$DEPLOY_HOME")
  mount | sed -n 's|^\(/dev/[^ ]*\) on \(.*\) (hfs,.*$|\1\t\2|p' | while IFS="$(printf '\t')" read -r _dv _mp; do
    case "$_mp" in "$_dh/work/stage-"*) ;; *) continue;; esac
    _n=${_mp##*/}; _pid=${_n##*-}; _r=${_n%-*}; _t=${_r##*-}; _why=
    case "$_pid" in ''|*[!0-9]*) _why="nome non conforme (pid)";; esac
    case "$_t" in [0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9]_[0-9][0-9][0-9][0-9][0-9][0-9]) ;; *) [ -n "$_why" ] || _why="nome non conforme (data)";; esac
    if [ -z "$_why" ]; then
      if ! kill -0 "$_pid" 2>/dev/null; then _why="processo $_pid assente"
      elif ! ps -p "$_pid" -o command= 2>/dev/null | grep -Eq 'backup|restore'; then _why="pid $_pid riusato da un altro comando"
      else _ts=$(LC_ALL=C date -j -f %Y%m%d_%H%M%S "$_t" +%s 2>/dev/null || echo 0); _ps=$(LC_ALL=C date -j -f '%a %b %e %T %Y' "$(LC_ALL=C ps -p "$_pid" -o lstart= 2>/dev/null | tr -s ' ')" +%s 2>/dev/null || echo 0)   # locale esplicito: lstart e %a/%b dipendono dal locale
        if [ "$_ts" -eq 0 ] || [ "$_ps" -eq 0 ]; then _why="avvio del processo $_pid non verificabile"; elif [ "$_ps" -gt $((_ts + 2)) ]; then _why="pid $_pid riusato (processo nato dopo la creazione del disco)"; fi; fi
    fi
    [ -z "$_why" ] || echo "ATTENZIONE disco RAM orfano: $_dv montato su $_mp ($_why): contiene dati in chiaro in memoria; NON smontato automaticamente (verifica a mano, poi: umount \"$_mp\" && hdiutil detach $_dv)"
  done
  return 0
}
# hash della CAUSA di un allarme (monitor): il testo senza i contatori che cambiano da soli (ore/minuti trascorsi); causa diversa = nuova notifica. Uso: alert_cause <testo>
alert_cause() { printf '%s' "$1" | sed -E 's/, [0-9]+ h fa//g; s/è [0-9]+ min/è/g' | shasum -a 256 | cut -c1-16; }
