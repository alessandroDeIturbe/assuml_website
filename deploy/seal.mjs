// Cifratura AUTENTICATA (AES-256-GCM, chiave 32 byte base64 in file). Formato: "ASSB1" | iv(12) | ciphertext | tag(16).
// Uso: node seal.mjs enc|dec <in> <out> <keyfile>. dec: DUE passate: la prima verifica il tag scartando il testo, solo se autentico la seconda scrive l'output (mai testo non autenticato su disco); altrimenti esce 1.
import crypto from 'node:crypto'
import fs from 'node:fs'
import { pipeline } from 'node:stream/promises'
import { Writable } from 'node:stream'

const [mode, inp, out, keyfile] = process.argv.slice(2)
const key = Buffer.from(fs.readFileSync(keyfile, 'utf8').trim(), 'base64')
if (key.length !== 32) { console.error('chiave non valida (servono 32 byte base64)'); process.exit(2) }
const MAGIC = Buffer.from('ASSB1')
try {
  if (mode === 'enc') {
    const iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', key, iv); c.setAAD(MAGIC)
    const ws = fs.createWriteStream(out, { mode: 0o600 }); ws.write(Buffer.concat([MAGIC, iv]))
    await pipeline(fs.createReadStream(inp), c, ws, { end: false }); ws.end(c.getAuthTag()); await new Promise(r => ws.on('finish', r))
  } else {
    const size = fs.statSync(inp).size, fd = fs.openSync(inp, 'r'), head = Buffer.alloc(17), tag = Buffer.alloc(16)
    fs.readSync(fd, head, 0, 17, 0); fs.readSync(fd, tag, 0, 16, size - 16); fs.closeSync(fd)
    if (size < 33 || !head.subarray(0, 5).equals(MAGIC)) throw new Error('formato non riconosciuto')
    const mk = () => { const d = crypto.createDecipheriv('aes-256-gcm', key, head.subarray(5, 17)); d.setAAD(MAGIC); d.setAuthTag(tag); return d }
    const body = () => fs.createReadStream(inp, { start: 17, end: size - 17 })
    await pipeline(body(), mk(), new Writable({ write(_, __, cb) { cb() } }))      // passata 1: verifica del tag, nulla su disco
    if (mode === 'chk') process.exit(0)                                           // chk: solo verifica di autenticità, nessun output (l'argomento <out> è ignorato)
    await pipeline(body(), mk(), fs.createWriteStream(out, { mode: 0o600 }))        // passata 2: autentico
  }
} catch (e) {
  if (mode === 'dec') { try { fs.statSync(out) && fs.renameSync(out, out + '.rejected') } catch {} }   // solo se la passata 2 è fallita a metà (I/O): mai usato
  console.error('seal:', mode !== 'enc' ? 'backup non autentico o corrotto' : e.message); process.exit(1)
}
