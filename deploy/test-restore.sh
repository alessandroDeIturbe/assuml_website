#!/bin/sh
# Test backup/restore su stack <env> con DB e bucket NUOVI (rt_<rnd>), mai quelli reali. Nessuna cancellazione (le risorse restano).
# Scenari: OK; backup rifiutato se il DB referenzia file assenti; backup manomesso; bundle autentico ma privo di un file; contenuto alterato.
set -eu
. "$(dirname "$0")/lib.sh"; load_env "${1:-test}"
export PATH=/opt/homebrew/opt/node@22/bin:$PATH
RND=$(openssl rand -hex 3); export DB_NAME="rt_$RND" BACKUP_BUCKET="assuml-rt-$RND"
W="$DEPLOY_HOME/work/restoretest-$ENVN-$RND"; mkdir -p "$W/seed/notes/u1" "$W/seed/receipts" "$W/out"; chmod -R go-rwx "$DEPLOY_HOME/work"
ok() { echo "OK  $1"; }; ko() { echo "KO  $1"; exit 1; }
psqlx() { dc exec -T db psql -v ON_ERROR_STOP=1 -q -U "$POSTGRES_USER" -d "${1}" ; }
echo "risorse: DB $DB_NAME, bucket $BACKUP_BUCKET, lavoro $W"
echo "CREATE DATABASE \"$DB_NAME\"" | psqlx postgres; "$D/migrate.sh" "$ENVN" >/dev/null
printf '%%PDF-1.4\nA\n%%%%EOF' > "$W/seed/notes/u1/a.pdf"; printf '\211PNG\r\n\032\nrec' > "$W/seed/receipts/r1.png"
(cd "$D/.." && node --env-file="$D/env/$ENVN.env" "$D/s3-sync.mjs" up "$W/seed" "$BACKUP_BUCKET" >/dev/null)
psqlx "$DB_NAME" <<SQL
INSERT INTO "User"(id,email) VALUES ('u1','u1@t.local'),('u2','u2@t.local');
INSERT INTO "Note"(id,title,"fileKey","authorId","updatedAt") VALUES ('n1','t','notes/u1/a.pdf','u1',now());
INSERT INTO "Purchase"(id,"userId","noteId","stripeId","amountPaid","receiptKey") VALUES ('p1','u2','n1','s1',1,'receipts/r1.png');
SQL
# 1 backup + restore felice
"$D/backup.sh" "$ENVN" "$W/out" >"$W/b1.log" 2>&1 || { cat "$W/b1.log"; ko "backup felice"; }
GOOD=$(ls -t "$W/out"/*_backup.tar.enc | head -1); ok "backup autenticato creato ($(basename "$GOOD"))"
"$D/restore-test.sh" "$ENVN" "$GOOD" >"$W/r1.log" 2>&1 && grep -q 'RESTORE OK' "$W/r1.log" && ok "restore OK (sha256 oggetti, chiavi referenziate)" || { cat "$W/r1.log"; ko "restore felice"; }
# 2a N2: nota PENDING senza file (upload abbandonato) NON blocca il backup: avviso + backup valido, restore OK
echo "INSERT INTO \"Note\"(id,title,\"fileKey\",\"authorId\",status,\"updatedAt\") VALUES ('n2','t','notes/u1/ASSENTE.pdf','u1','PENDING_APPROVAL',now())" | psqlx "$DB_NAME"
mkdir -p "$W/out3"; "$D/backup.sh" "$ENVN" "$W/out3" >"$W/b3.log" 2>&1 && grep -q 'AVVISO: 1 note non approvate' "$W/b3.log" && ok "N2: nota PENDING senza file = avviso, backup riuscito" || { cat "$W/b3.log"; ko "pending senza file blocca il backup"; }
"$D/restore-test.sh" "$ENVN" "$(ls -t "$W/out3"/*_backup.tar.enc | head -1)" >"$W/r2a.log" 2>&1 && grep -q 'RESTORE OK' "$W/r2a.log" && ok "N2: restore OK anche con nota PENDING senza file" || { cat "$W/r2a.log"; ko "restore con pending senza file"; }
# 2b backup fail-closed: una nota APPROVED referenzia un file assente dallo storage; l'esito è visibile in last_failure.txt
echo "UPDATE \"Note\" SET status='APPROVED' WHERE id='n2'" | psqlx "$DB_NAME"
mkdir -p "$W/out2"; if "$D/backup.sh" "$ENVN" "$W/out2" >"$W/b2.log" 2>&1; then ko "backup di dati incompleti accettato"; else grep -q 'BACKUP RIFIUTATO' "$W/b2.log" && ok "B2: backup RIFIUTATO se una nota APPROVED referenzia un file assente" || ko "rifiuto senza messaggio atteso"; fi
[ -z "$(ls "$W/out2" 2>/dev/null | grep -v last_failure.txt)" ] && ok "nessun artefatto prodotto dal backup rifiutato" || ko "artefatto prodotto"
grep -q '^rc=1' "$W/out2/last_failure.txt" && ok "fallimento registrato in last_failure.txt (visibile in bg.sh status)" || ko "last_failure.txt assente"
# 3 backup manomesso (un byte)
python3 - "$GOOD" "$W/tampered.enc" <<'PY'
import sys; b=bytearray(open(sys.argv[1],'rb').read()); b[len(b)//2]^=1; open(sys.argv[2],'wb').write(b)
PY
"$D/restore-test.sh" "$ENVN" "$W/tampered.enc" >"$W/r3.log" 2>&1 && ko "backup manomesso ripristinato" || { grep -q 'non autentico' "$W/r3.log" && ok "B3: backup manomesso rifiutato (GCM)" || { cat "$W/r3.log"; ko "messaggio"; }; }
# preparo l'estratto del backup buono per forgiare bundle autentici ma incompleti/alterati
mkdir -p "$W/x"; node "$D/seal.mjs" dec "$GOOD" "$W/x/bundle.tar" "$D/env/backup.key"; tar -C "$W/x" -xf "$W/x/bundle.tar"
forge() { # nome: tar da cartella $1 -> sigillato con la chiave vera
  tar -C "$1" -cf "$W/$2.tar" db.dump files manifest.tsv refs.snapshot.txt meta.json; node "$D/seal.mjs" enc "$W/$2.tar" "$W/$2.enc" "$D/env/backup.key"; }
# 4 bundle autentico senza un file (e senza la sua riga di manifest): il DB lo referenzia
mkdir -p "$W/y/files"; cp "$W/x/db.dump" "$W/x/refs.snapshot.txt" "$W/x/meta.json" "$W/y/"; grep -v 'receipts/r1.png' "$W/x/manifest.tsv" > "$W/y/manifest.tsv" || true
(cd "$W/x/files" && tar -cf - --exclude receipts/r1.png .) | tar -C "$W/y/files" -xf -
forge "$W/y" missing
"$D/restore-test.sh" "$ENVN" "$W/missing.enc" >"$W/r4.log" 2>&1 && ko "restore con file perso accettato" || { grep -q 'assenti dal backup' "$W/r4.log" && ok "B2: restore FALLISCE se un file referenziato manca dal backup" || { cat "$W/r4.log"; ko "messaggio r4"; }; }
# 5 bundle autentico con contenuto di un file alterato (manifest invariato)
mkdir -p "$W/z"; cp -R "$W/x/files" "$W/z/files"; cp "$W/x/db.dump" "$W/x/refs.snapshot.txt" "$W/x/meta.json" "$W/x/manifest.tsv" "$W/z/"
printf '%%PDF-1.4\nALTERATO\n%%%%EOF' > "$W/z/files/notes/u1/a.pdf"
forge "$W/z" altered
"$D/restore-test.sh" "$ENVN" "$W/altered.enc" >"$W/r5.log" 2>&1 && ko "restore con contenuto alterato accettato" || { grep -q 'diversi dal manifest' "$W/r5.log" && ok "restore FALLISCE se il contenuto non coincide col manifest (sha256)" || { cat "$W/r5.log"; ko "messaggio r5"; }; }
echo "BACKUP/RESTORE: tutti i test OK"
