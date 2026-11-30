// Retention 30 giorni promessa dall'informativa privacy: ricevute di pagamento, backup, log ruotati.
// Uso: node --env-file=deploy/env/<env>.env deploy/retention.mjs [--apply]
// SENZA --apply non cancella nulla: stampa cosa farebbe. Lo lancia l'agente giornaliero `logrotate` (bg.sh, 04:15) con --apply.
// Regole: una ricevuta ancora da verificare (appunti PENDING_APPROVAL, shop RECEIPT_SUBMITTED) NON si cancella (si segnala);
// si azzera Purchase.receiptKey / ShopOrder.receiptKey PRIMA di cancellare l'oggetto;
// gli oggetti senza acquisto (orfani) dopo 30 giorni si cancellano; dei backup restano SEMPRE i 3 più recenti.
// ponytail: i log ATTIVI ruotano per dimensione (BG_LOG_MAX_MB), quindi con poco traffico possono contenere righe più vecchie di 30 giorni;
//   si cancellano solo le generazioni ruotate (*.log.1/.2/.3). Upgrade: rotazione per età dei log attivi.
import { readdirSync, statSync, unlinkSync, existsSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { homedir } from 'node:os'
import { fileURLToPath } from 'node:url'

const DAY = 86400e3

// Puro: oggetti S3 {Key, LastModified} + mappa chiave->stato acquisto (assente = orfana) -> {del, keep, warn}
export function planReceipts(objs, statusByKey, now, days = 30) {
  const cutoff = now - days * DAY, out = { del: [], keep: [], warn: [] }
  for (const o of objs) {
    if (+new Date(o.LastModified) >= cutoff) out.keep.push(o.Key)
    // ricevuta ancora da verificare: appunti (PENDING_APPROVAL) o shop (RECEIPT_SUBMITTED) -> si segnala, non si cancella
    else if (['PENDING_APPROVAL', 'RECEIPT_SUBMITTED'].includes(statusByKey.get(o.Key))) out.warn.push(o.Key)
    else out.del.push(o.Key)
  }
  return out
}

// Puro: file {name, mtimeMs} -> nomi da cancellare (più vecchi di `days`), mai i `keepNewest` più recenti
export function planFiles(files, now, days = 30, keepNewest = 0) {
  const cutoff = now - days * DAY
  const keep = new Set([...files].sort((a, b) => b.mtimeMs - a.mtimeMs).slice(0, keepNewest).map(f => f.name))
  return files.filter(f => f.mtimeMs < cutoff && !keep.has(f.name)).map(f => f.name)
}

const ls = (dir, re) => existsSync(dir) ? readdirSync(dir).filter(n => re.test(n)).map(n => ({ name: n, mtimeMs: statSync(join(dir, n)).mtimeMs })) : []

async function main() {
  const apply = process.argv.includes('--apply'), e = process.env, now = Date.now()
  const say = (...a) => console.log('[retention]', apply ? 'APPLY' : 'DRY-RUN', ...a)
  const envn = (e.COMPOSE_PROJECT_NAME ?? '').replace(/^assuml_/, '')
  if (!envn) throw new Error('COMPOSE_PROJECT_NAME mancante: lancia con --env-file=deploy/env/<env>.env')
  const home = e.ASSUML_DEPLOY_HOME ?? join(homedir(), '.assuml-deploy')
  // --days=N solo per prove manuali su ambienti sintetici: su prod non scende MAI sotto 30 (il job pianificato non lo passa)
  const dflag = process.argv.find(a => a.startsWith('--days=')), days = dflag ? Number(dflag.slice(7)) : 30
  if (!Number.isInteger(days) || days < 0 || (envn === 'prod' && days < 30)) throw new Error(`--days non valido (${dflag}); su prod minimo 30`)

  // 1) backup: > 30 giorni, mai i 3 più recenti (e il loro .sha256)
  const bdir = join(home, 'backups', envn)
  for (const n of planFiles(ls(bdir, /_backup\.tar\.enc$/), now, days, 3)) {
    say('backup', n); if (apply) for (const f of [n, n + '.sha256']) if (existsSync(join(bdir, f))) unlinkSync(join(bdir, f))
  }
  // 2) log ruotati > 30 giorni
  const sdir = join(dirname(fileURLToPath(import.meta.url)), 'state', envn)
  for (const n of planFiles(ls(sdir, /\.log\.[0-9]+$/), now, days)) { say('log', n); if (apply) unlinkSync(join(sdir, n)) }

  // 3) ricevute di pagamento: oggetti S3 > 30 giorni
  process.env.DATABASE_URL = `postgresql://${e.APP_DB_USER}:${e.APP_DB_PASSWORD}@127.0.0.1:${e.PG_PORT}/${e.POSTGRES_DB}`
  const { PrismaClient } = await import('@prisma/client'), { S3Client, ListObjectsV2Command, DeleteObjectCommand } = await import('@aws-sdk/client-s3')
  const prisma = new PrismaClient(), bucket = e.MINIO_BUCKET
  const s3 = new S3Client({ endpoint: `http://127.0.0.1:${e.MINIO_PORT}`, region: 'us-east-1', forcePathStyle: true, credentials: { accessKeyId: e.MINIO_ROOT_USER, secretAccessKey: e.MINIO_ROOT_PASSWORD } })
  try {
    const objs = []; let token
    do { const r = await s3.send(new ListObjectsV2Command({ Bucket: bucket, Prefix: 'payment-receipts/', ContinuationToken: token })); objs.push(...(r.Contents ?? [])); token = r.NextContinuationToken } while (token)
    const old = objs.filter(o => +new Date(o.LastModified) < now - days * DAY)
    const rows = old.length ? await prisma.purchase.findMany({ where: { receiptKey: { in: old.map(o => o.Key) } }, select: { receiptKey: true, purchaseStatus: true } }) : []
    const plan = planReceipts(objs, new Map(rows.map(r => [r.receiptKey, r.purchaseStatus])), now, days)
    for (const k of plan.warn) say('ATTENZIONE ricevuta >30 giorni ancora da verificare (non cancellata):', k)
    for (const k of plan.del) {
      say('ricevuta', k)
      if (apply) { await prisma.purchase.updateMany({ where: { receiptKey: k }, data: { receiptKey: null } }); await s3.send(new DeleteObjectCommand({ Bucket: bucket, Key: k })) }
    }
    say(`riepilogo ricevute: ${plan.del.length} da cancellare, ${plan.warn.length} da verificare, ${plan.keep.length} recenti`)

    // 4) ricevute dello shop (V5): stesse regole; anche quelle rifiutate (ordine di nuovo PENDING_PAYMENT) o sostituite (orfane).
    //    Si azzera ShopOrder.receiptKey PRIMA di cancellare l'oggetto.
    const sobjs = []; token = undefined
    do { const r = await s3.send(new ListObjectsV2Command({ Bucket: bucket, Prefix: 'shop-receipts/', ContinuationToken: token })); sobjs.push(...(r.Contents ?? [])); token = r.NextContinuationToken } while (token)
    const sold = sobjs.filter(o => +new Date(o.LastModified) < now - days * DAY)
    const srows = sold.length ? await prisma.shopOrder.findMany({ where: { receiptKey: { in: sold.map(o => o.Key) } }, select: { receiptKey: true, status: true } }) : []
    const splan = planReceipts(sobjs, new Map(srows.map(r => [r.receiptKey, r.status])), now, days)
    for (const k of splan.warn) say('ATTENZIONE ricevuta shop >30 giorni ancora da verificare (non cancellata):', k)
    for (const k of splan.del) {
      say('ricevuta shop', k)
      if (apply) { await prisma.shopOrder.updateMany({ where: { receiptKey: k }, data: { receiptKey: null } }); await s3.send(new DeleteObjectCommand({ Bucket: bucket, Key: k })) }
    }
    say(`riepilogo ricevute shop: ${splan.del.length} da cancellare, ${splan.warn.length} da verificare, ${splan.keep.length} recenti`)
  } finally { await prisma.$disconnect() }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main().catch(err => { console.error('[retention] ERRORE', err.message); process.exit(1) })
