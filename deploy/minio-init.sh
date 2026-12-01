#!/bin/sh
# Eseguito DENTRO il container MinIO da start-stack.sh (dc exec -T storage sh -s < deploy/minio-init.sh). Idempotente.
# Utente app (S3_APP_KEY) con policy limitata al solo bucket MINIO_BUCKET. Credenziali dall'ambiente del container, mai negli argomenti sul Mac.
set -eu
export MC_HOST_l="http://$MINIO_ROOT_USER:$MINIO_ROOT_PASSWORD@127.0.0.1:9000"
P=/tmp/assuml-app-policy.json
cat > "$P" <<J
{"Version":"2012-10-17","Statement":[
 {"Effect":"Allow","Action":["s3:ListBucket","s3:GetBucketLocation"],"Resource":["arn:aws:s3:::$MINIO_BUCKET"]},
 {"Effect":"Allow","Action":["s3:GetObject","s3:PutObject","s3:DeleteObject"],"Resource":["arn:aws:s3:::$MINIO_BUCKET/*"]}
]}
J
mc admin policy create l assuml-app "$P" >/dev/null
mc admin user add l "$S3_APP_KEY" "$S3_APP_SECRET" >/dev/null
# nell'immagine non c'è grep: controllo con case sull'output JSON
case "$(mc admin user info l "$S3_APP_KEY" --json)" in *assuml-app*) ;; *) mc admin policy attach l assuml-app --user "$S3_APP_KEY" >/dev/null;; esac
echo "minio-init ok"
