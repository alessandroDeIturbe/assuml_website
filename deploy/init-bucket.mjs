// Crea bucket privato con versioning. Uso: node --env-file=deploy/env/test.env deploy/init-bucket.mjs
import { S3Client, CreateBucketCommand, PutBucketVersioningCommand, HeadBucketCommand, PutBucketLifecycleConfigurationCommand } from '@aws-sdk/client-s3'
const c = new S3Client({ endpoint: `http://127.0.0.1:${process.env.MINIO_PORT}`, region: 'us-east-1', forcePathStyle: true,
  credentials: { accessKeyId: process.env.MINIO_ROOT_USER, secretAccessKey: process.env.MINIO_ROOT_PASSWORD } })
const Bucket = process.env.MINIO_BUCKET
try { await c.send(new HeadBucketCommand({ Bucket })) } catch { await c.send(new CreateBucketCommand({ Bucket })) }
await c.send(new PutBucketVersioningCommand({ Bucket, VersioningConfiguration: { Status: 'Enabled' } }))
// MinIO: le versioni non correnti (es. ricevute cancellate da retention.mjs) spariscono dopo 1 giorno, così la retention di 30 giorni vale anche sul disco
if (process.env.STORAGE === 'minio') await c.send(new PutBucketLifecycleConfigurationCommand({ Bucket, LifecycleConfiguration: { Rules: [
  { ID: 'noncurrent-1d', Status: 'Enabled', Filter: { Prefix: '' }, NoncurrentVersionExpiration: { NoncurrentDays: 1 }, Expiration: { ExpiredObjectDeleteMarker: true } }] } }))
console.log('bucket pronto', Bucket)
