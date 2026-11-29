#!/bin/sh
# Segreti casuali per ambiente, deploy/env/<nome>.env (600), non stampati. Non sovrascrive.
#   gen-secrets.sh                      -> test e prod con porte di default (solo se mancanti)
#   gen-secrets.sh new <nome> <pg> <s3> <proxy> <blue> <green> <testA> <testB>   (ambiente isolato, es. iso 57432 57000 3410 3411 3412 3403 3404)
#   gen-secrets.sh upgrade <nome>       -> aggiunge a un env esistente le variabili mancanti (ruolo DB app, identità S3 app, porte)
set -eu
cd "$(dirname "$0")"; mkdir -p env && chmod 700 env
r() { openssl rand -hex 24; }
write_new() { # nome pg s3 proxy blue green ta tb
  f="env/$1.env"; [ -e "$f" ] && { echo "$f esiste, non toccato"; return; }
  umask 077
  cat > "$f" <<E
COMPOSE_PROJECT_NAME=assuml_$1
PG_PORT=$2
MINIO_PORT=$3
BG_PROXY_PORT=$4
BG_BLUE_PORT=$5
BG_GREEN_PORT=$6
TEST_PORT_A=$7
TEST_PORT_B=$8
POSTGRES_USER=assuml_$1
POSTGRES_PASSWORD=$(r)
POSTGRES_DB=assuml_$1
MINIO_ROOT_USER=root_$(openssl rand -hex 6)
MINIO_ROOT_PASSWORD=$(r)
MINIO_BUCKET=assuml-notes-$1
AUTH_SECRET=$(openssl rand -base64 32)
STRIPE_SECRET_KEY=sk_test_mock_$(r)
STRIPE_WEBHOOK_SECRET=whsec_$(r)
STRIPE_NOTE_WEBHOOK_SECRET=whsec_$(r)
E
  chmod 600 "$f"; upgrade "$1"; echo "creato $f"
}
upgrade() { # aggiunge variabili mancanti
  f="env/$1.env"; [ -f "$f" ] || { echo "manca $f"; return 1; }
  add() { grep -q "^$1=" "$f" || echo "$1=$2" >> "$f"; }
  add APP_DB_USER "app_$1"; add APP_DB_PASSWORD "$(r)"
  add S3_APP_KEY "app_$(openssl rand -hex 6)"; add S3_APP_SECRET "$(r)"
  add S3_CONFIG "./env/$1.s3.json"
  add SEAWEED_IMAGE "chrislusf/seaweedfs@sha256:7ca46aeae2f223b37e5d91593c17ab37738eec6df6ab69b48a0487f7643342b9"; add POSTGRES_IMAGE "postgres@sha256:f2f98726820d0342055351c6e9d36e705f5bfffb3dd53ff556325114b08afb6d"
  # MinIO (attivo solo con STORAGE=minio, aggiunto a mano al passaggio dell'env): immagine pinnata e console su MINIO_PORT+1
  add MINIO_IMAGE "pgsty/minio@sha256:b6bfe7239bfc83fb90d31612d9704d86039dd714f7904b3f1ad68f211e602372"
  add MINIO_CONSOLE_PORT "$(( $(sed -n 's/^MINIO_PORT=//p' "$f") + 1 ))"
  chmod 600 "$f"
  # config S3: admin (tutto) + app (solo lettura/scrittura/lista sul proprio bucket, niente gestione bucket)
  ( set -a; . "./$f"; set +a; umask 077
    cat > "env/$1.s3.json" <<J
{"identities":[
 {"name":"admin","credentials":[{"accessKey":"$MINIO_ROOT_USER","secretKey":"$MINIO_ROOT_PASSWORD"}],"actions":["Admin","Read","Write","List","Tagging"]},
 {"name":"app","credentials":[{"accessKey":"$S3_APP_KEY","secretKey":"$S3_APP_SECRET"}],"actions":["Read:$MINIO_BUCKET","Write:$MINIO_BUCKET","List:$MINIO_BUCKET"]}
]}
J
  )
  echo "env/$1.env aggiornato"
}
case "${1:-}" in
  new) shift; write_new "$@" ;;
  upgrade) upgrade "$2" ;;
  *) write_new test 55432 59000 3310 3311 3312 3203 3204; write_new prod 55433 59010 3300 3301 3302 3213 3214 ;;
esac
