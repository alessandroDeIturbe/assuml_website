// Readiness dello storage in SOLA LETTURA: richiesta S3 autenticata (ListBuckets, credenziali admin dall'env). Non crea né modifica nulla.
// Esce 0 se lo storage risponde; stampa "bucket-assente" se MINIO_BUCKET non esiste (la creazione è esplicita: INIT_BUCKET=1 deploy/start-stack.sh <env>).
import { S3Client, ListBucketsCommand } from '@aws-sdk/client-s3'
const c = new S3Client({ endpoint: `http://127.0.0.1:${process.env.MINIO_PORT}`, region: 'us-east-1', forcePathStyle: true, requestHandler: { requestTimeout: 3000 },
  credentials: { accessKeyId: process.env.MINIO_ROOT_USER, secretAccessKey: process.env.MINIO_ROOT_PASSWORD } })
try { const r = await c.send(new ListBucketsCommand({})); if (!(r.Buckets ?? []).some(b => b.Name === process.env.MINIO_BUCKET)) console.log('bucket-assente') }
catch { process.exit(1) }
