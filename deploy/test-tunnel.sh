#!/bin/sh
# Test di deploy/tunnel.sh con un cloudflared FINTO: nessuna rete, nessun launchctl, nessun servizio reale.
# Verifica che il token passi SOLO per variabile d'ambiente (mai negli argomenti del processo né nel plist) e i casi d'errore.
# Uso: sh deploy/test-tunnel.sh   (exit 0 = tutti OK). Nessuna cancellazione: la directory temporanea resta (percorso stampato).
set -u
D="$(cd "$(dirname "$0")" && pwd)"; T=$(mktemp -d); trap 'echo "directory di test conservata: $T"' EXIT
ok() { echo "OK  $1"; }; ko() { echo "KO  $1"; exit 1; }
TOK=tok_FIXTURE_0123456789
mkdir "$T/bin"; cat > "$T/bin/cloudflared" <<'S'
#!/bin/sh
echo "ARGV=$*" > "$OUT_FILE"; echo "ENVTOKEN=$TUNNEL_TOKEN" >> "$OUT_FILE"
S
chmod +x "$T/bin/cloudflared"
printf 'CF_DOMAIN=x.example\nNOTES=riga con spazi, = e simboli\nCF_TUNNEL_TOKEN=%s\n' "$TOK" > "$T/ok.env"
printf 'CF_DOMAIN=x.example\nCF_TUNNEL_TOKEN=\n' > "$T/vuoto.env"
run() { f=$1; shift; env PATH="$T/bin:$PATH" OUT_FILE="$T/out.txt" CF_ENV_FILE="$f" sh "$D/tunnel.sh" "$@" 2>"$T/err.txt"; }

run "$T/ok.env" run prod; rc=$?
[ "$rc" = 0 ] && [ -f "$T/out.txt" ] && ok "run con token: cloudflared avviato (exit 0)" || ko "run con token rc=$rc"
grep -q "^ENVTOKEN=$TOK\$" "$T/out.txt" && ok "il token arriva a cloudflared per variabile d'ambiente TUNNEL_TOKEN" || ko "token assente nell'ambiente"
grep -q '^ARGV=tunnel --no-autoupdate run$' "$T/out.txt" && ok "argomenti: solo 'tunnel --no-autoupdate run'" || ko "argomenti inattesi: $(grep ARGV "$T/out.txt")"
grep '^ARGV=' "$T/out.txt" | grep -q "$TOK" && ko "il token è negli ARGOMENTI (visibile con ps)" || ok "il token NON è negli argomenti del processo"

mv "$T/out.txt" "$T/out.prima.txt"
run "$T/vuoto.env" run prod; rc=$?
[ "$rc" = 2 ] && [ ! -f "$T/out.txt" ] && ok "token vuoto: exit 2 e cloudflared NON avviato" || ko "token vuoto rc=$rc"
grep -q 'CF_TUNNEL_TOKEN' "$T/err.txt" && ok "token vuoto: messaggio d'errore chiaro" || ko "messaggio assente"

run "$T/ok.env" plist prod > "$T/plist.xml"; rc=$?
[ "$rc" = 0 ] && grep -q 'tunnel.sh' "$T/plist.xml" && grep -q '<key>KeepAlive</key>' "$T/plist.xml" && grep -q '<string>run</string>' "$T/plist.xml" && ok "plist: lancia tunnel.sh run, KeepAlive su uscita anomala" || ko "plist incompleto"
grep -q "$TOK" "$T/plist.xml" && ko "il TOKEN è nel plist" || ok "il plist NON contiene il token"
grep -q 'ch.assuml.prod.tunnel' "$T/plist.xml" && ok "plist: etichetta ch.assuml.prod.tunnel" || ko "etichetta errata"

run "$T/ok.env" run '../x'; rc=$?
[ "$rc" = 2 ] && ok "nome ambiente non valido rifiutato (exit 2)" || ko "ambiente non valido rc=$rc"
run "$T/ok.env" boh prod; rc=$?
[ "$rc" = 2 ] && ok "comando sconosciuto rifiutato (exit 2)" || ko "comando sconosciuto rc=$rc"
echo "TUTTI OK"
