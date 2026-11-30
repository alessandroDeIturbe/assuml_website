// Reverse proxy locale blue-green: inoltra a 127.0.0.1:<porta dello slot attivo>, letto da <STATE_DIR>/active a ogni richiesta.
// Unico processo da esporre (cloudflared). Ascolta solo su 127.0.0.1. Uso: STATE_DIR=... PROXY_PORT=... TRUST_CF=0|1 node proxy.mjs  (TRUST_CF OBBLIGATORIO e esplicito: 1 solo dietro Cloudflare/cloudflared come unico ingresso)
// Header: x-forwarded-for è SOVRASCRITTO con l'indirizzo del peer (un client non lo forgia); cf-connecting-ip passa solo con TRUST_CF=1 (dietro Cloudflare), altrimenti è rimosso.
// Corpo richiesta, limite PER ROTTA (413 oltre, anche in chunked: conteggio nel flusso, upstream abbattuto): auth 64 KB; webhook e donazioni 256 KB; upload file (/api/storage/proxy) 26 MB (25 + margine);
// ricevuta (/api/notes/<id>/pay e /api/shop/orders/<id>/receipt) 11 MB; foto del sito (/api/admin/images) 6 MB (5 + margine); tutto il resto 1 MB (JSON). ponytail: tetti fissi, il limite vero per file è applicato dalle route; per-route configurabile se serve.
// /api/health non è raggiungibile da qui (bg.sh lo chiama sulla porta dello slot): niente amplificazione né info su DB/storage dall'esterno.
import http from 'node:http'
import fs from 'node:fs'

const { STATE_DIR, PROXY_PORT, TRUST_CF } = process.env
if (TRUST_CF !== '0' && TRUST_CF !== '1') { console.error('TRUST_CF deve essere 0 o 1 (esplicito): 1 solo con Cloudflare come unico ingresso'); process.exit(2) }
const ports = JSON.parse(fs.readFileSync(`${STATE_DIR}/ports.json`, 'utf8'))   // { blue: 3301, green: 3302 }
const slot = () => fs.readFileSync(`${STATE_DIR}/active`, 'utf8').trim()

const KB = 1024, MB = 1024 * 1024
const LIMITS = [[/^\/api\/auth(\/|$)/, 64 * KB], [/^\/api\/(donate|notes\/webhook)(\/|$)/, 256 * KB], [/^\/api\/storage\/proxy$/, 26 * MB], [/^\/api\/notes\/[^/]+\/pay$/, 11 * MB], [/^\/api\/shop\/orders\/[^/]+\/receipt$/, 11 * MB],[/^\/api\/admin\/images$/, 6 * MB]]
const bodyLimit = (p) => LIMITS.find(([re]) => re.test(p))?.[1] ?? 1 * MB

http.createServer((req, res) => {
  let name, port
  try { name = slot(); port = ports[name] } catch { res.writeHead(503).end('Servizio non configurato'); return }
  if (!port) { res.writeHead(503).end('Servizio non configurato'); return }
  // normalizza (dot-segment, %2e) e controlla anche la forma decodificata (%2F, %68...); all'upstream va il path normalizzato ma NON decodificato: ciò che controllo copre ciò che Next vede
  // 'http://x' + req.url (non new URL(url, base)): '//accedi' resta il path '//accedi' e non diventa host. Se la decodifica fallisce si controlla la sola forma grezza (l'upstream risponderà 400).
  let u, d; try { u = new URL('http://x' + req.url) } catch { res.writeHead(400).end('Bad request'); return }
  try { d = new URL('http://x' + decodeURIComponent(u.pathname)) } catch { d = u }
  if ([u, d].some(x => x.pathname.toLowerCase().replace(/\/+$/, '') === '/api/health')) { res.writeHead(404).end('Not found'); return }
  const limit = bodyLimit(u.pathname.toLowerCase().replace(/\/+$/, ''))
  const tooBig = () => { if (!res.headersSent) res.writeHead(413, { connection: 'close' }); res.end('Payload too large', () => req.socket.destroy()) }
  if (Number(req.headers['content-length']) > limit) { tooBig(); return }
  const headers = { ...req.headers, 'x-forwarded-for': req.socket.remoteAddress }
  delete headers['x-real-ip']; delete headers['forwarded']; if (TRUST_CF !== '1') delete headers['cf-connecting-ip']
  const up = http.request({ host: '127.0.0.1', port, path: u.pathname + u.search, method: req.method, headers }, (r) => {
    res.writeHead(r.statusCode, process.env.EXPOSE_SLOT === '1' ? { ...r.headers, 'x-bg-slot': name } : r.headers); r.pipe(res)
  })
  up.on('error', () => { if (!res.headersSent) res.writeHead(502); res.end('Upstream non disponibile') })
  let n = 0, over = false
  req.on('data', (c) => { n += c.length; if (n > limit && !over) { over = true; req.unpipe(up); up.destroy(); tooBig() } })
  req.pipe(up)
}).listen(Number(PROXY_PORT), '127.0.0.1', () => console.log(`proxy 127.0.0.1:${PROXY_PORT}`))
