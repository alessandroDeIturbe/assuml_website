// Copia bucket <-> cartella con manifest. Credenziali ADMIN dall'env (MINIO_ROOT_*), porta MINIO_PORT.
//   node --env-file=env/<amb>.env s3-sync.mjs down <dir> <bucket> <manifest.tsv>   (key \t size \t sha256)
//   node --env-file=env/<amb>.env s3-sync.mjs up   <dir> <bucket>
import { S3Client, ListObjectsV2Command, GetObjectCommand, PutObjectCommand, CreateBucketCommand, HeadBucketCommand } from '@aws-sdk/client-s3'
import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto'
const [mode, a, b, manifest] = process.argv.slice(2)
const c = new S3Client({ endpoint: `http://127.0.0.1:${process.env.MINIO_PORT}`, region: 'us-east-1', forcePathStyle: true,
  credentials: { accessKeyId: process.env.MINIO_ROOT_USER, secretAccessKey: process.env.MINIO_ROOT_PASSWORD } })
if (mode === 'down') {
  const rows = []; let token
  do {
    const r = await c.send(new ListObjectsV2Command({ Bucket: b, ContinuationToken: token }))
    for (const o of r.Contents ?? []) {
      const f = path.join(a, o.Key); fs.mkdirSync(path.dirname(f), { recursive: true })
      const buf = Buffer.from(await (await c.send(new GetObjectCommand({ Bucket: b, Key: o.Key }))).Body.transformToByteArray())
      fs.writeFileSync(f, buf); rows.push(`${o.Key}\t${buf.length}\t${crypto.createHash('sha256').update(buf).digest('hex')}`)
    }
    token = r.NextContinuationToken
  } while (token)
  fs.mkdirSync(a, { recursive: true }); if (manifest) fs.writeFileSync(manifest, rows.sort().join('\n') + (rows.length ? '\n' : ''))
  console.log(`scaricati ${rows.length} oggetti da ${b}`)
} else if (mode === 'up') {
  try { await c.send(new HeadBucketCommand({ Bucket: b })) } catch { await c.send(new CreateBucketCommand({ Bucket: b })) }
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)])
  let n = 0
  for (const f of fs.existsSync(a) ? walk(a) : []) { await c.send(new PutObjectCommand({ Bucket: b, Key: path.relative(a, f), Body: fs.readFileSync(f) })); n++ }
  console.log(`caricati ${n} oggetti in ${b}`)
}
