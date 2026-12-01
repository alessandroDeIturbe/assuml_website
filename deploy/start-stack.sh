#!/bin/sh
# Avvio stack (Colima se serve + compose) e attesa readiness. Usato dall'agente launchd "stack" dopo il login. Uso: start-stack.sh <env>
set -eu
. "$(dirname "$0")/lib.sh"; load_env "$1"
export PATH=/opt/homebrew/bin:/usr/local/bin:$PATH
# Colima è condiviso con altri progetti: lo avvio solo se non gestito da brew services e fermo.
if ! docker info >/dev/null 2>&1; then
  launchctl list 2>/dev/null | grep -q 'sh.brew.colima' || { command -v colima >/dev/null && colima start >/dev/null 2>&1 || true; }
  i=0; until docker info >/dev/null 2>&1; do i=$((i+1)); [ $i -gt 90 ] && die "Docker non disponibile dopo 180s"; sleep 2; done
fi
check_s3cfg
dc up -d >/dev/null
wait_ready 60 || die "stack $1 non pronto (Postgres o storage non rispondono a una richiesta reale)"
[ "${STORAGE:-}" != minio ] || dc exec -T storage sh -s < "$D/minio-init.sh" || die "MinIO: utente app/policy non configurati (deploy/minio-init.sh)"
[ "${INIT_BUCKET:-}" != 1 ] || node --env-file="$ENVF" "$D/init-bucket.mjs"   # creazione bucket SOLO esplicita (primo avvio di un env)
[ "$(node --env-file="$ENVF" "$D/ready.mjs" 2>/dev/null)" != bucket-assente ] || echo "AVVISO: bucket $MINIO_BUCKET assente (volume perso?): /api/health sarà KO; primo avvio: INIT_BUCKET=1 deploy/start-stack.sh $1" >&2
echo "stack $1 pronto"
