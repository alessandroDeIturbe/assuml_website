// L6: l'app gira con credenziali a privilegi ridotti. Richiede env con APP_DB_*/S3_APP_* (es. iso). Uso: node --env-file=deploy/env/<env>.env --test tests/privileges.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { PrismaClient } from '@prisma/client'
import { S3Client, PutObjectCommand, GetObjectCommand, CreateBucketCommand, PutBucketVersioningCommand, DeleteBucketCommand, ListObjectsV2Command } from '@aws-sdk/client-s3'

const E = process.env
if (!E.APP_DB_USER) { test('privileges: env senza ruoli applicativi', { skip: true }, () => {}) } else {
  const url = (u, p) => `postgresql://${u}:${p}@127.0.0.1:${E.PG_PORT}/${E.POSTGRES_DB}`
  const app = new PrismaClient({ datasources: { db: { url: url(E.APP_DB_USER, E.APP_DB_PASSWORD) } } })
  test('DB app: DML consentito', async () => {
    assert.ok(Array.isArray(await app.$queryRaw`SELECT id FROM "Note" LIMIT 1`))
  })
  test('DB app: nessun DDL, nessun accesso a _prisma_migrations, non superuser', async () => {
    // Verifica dei privilegi dal catalogo: nessuna istruzione distruttiva viene eseguita.
    const [p] = await app.$queryRaw`SELECT
      has_schema_privilege(current_user, 'public', 'CREATE') AS schema_create,
      has_database_privilege(current_user, current_database(), 'CREATE') AS db_create,
      has_table_privilege(current_user, '"Note"', 'TRUNCATE') AS wipe_note,
      has_table_privilege(current_user, '"Purchase"', 'TRUNCATE') AS wipe_purchase,
      has_table_privilege(current_user, '"Note"', 'REFERENCES') AS refs,
      has_table_privilege(current_user, '"Note"', 'TRIGGER') AS trig,
      has_table_privilege(current_user, '"_prisma_migrations"', 'SELECT') AS migr_select,
      has_table_privilege(current_user, '"Note"', 'INSERT') AS note_insert,
      (SELECT pg_get_userbyid(relowner) = current_user FROM pg_class WHERE oid = '"Note"'::regclass) AS owns_note`
    assert.deepEqual(p, { schema_create: false, db_create: false, wipe_note: false, wipe_purchase: false, refs: false, trig: false, migr_select: false, note_insert: true, owns_note: false })
    const [r] = await app.$queryRaw`SELECT rolsuper, rolcreatedb, rolcreaterole FROM pg_roles WHERE rolname = current_user`
    assert.deepEqual(r, { rolsuper: false, rolcreatedb: false, rolcreaterole: false })
  })
  const s3 = (k, s) => new S3Client({ endpoint: `http://127.0.0.1:${E.MINIO_PORT}`, region: 'us-east-1', forcePathStyle: true, credentials: { accessKeyId: k, secretAccessKey: s } })
  const A = s3(E.S3_APP_KEY, E.S3_APP_SECRET)
  test('S3 app: lettura/scrittura sul proprio bucket', async () => {
    await A.send(new PutObjectCommand({ Bucket: E.MINIO_BUCKET, Key: 'priv-test/x.txt', Body: 'x' }))
    assert.equal(await (await A.send(new GetObjectCommand({ Bucket: E.MINIO_BUCKET, Key: 'priv-test/x.txt' }))).Body.transformToString(), 'x')
  })
  test('S3 app: nessuna gestione bucket, nessun altro bucket, nessuna credenziale root da env', async () => {
    await assert.rejects(A.send(new CreateBucketCommand({ Bucket: 'evil-' + Date.now() })))
    await assert.rejects(A.send(new ListObjectsV2Command({ Bucket: E.MINIO_BUCKET + '-restore' })))
    await assert.rejects(s3('any', 'any').send(new ListObjectsV2Command({ Bucket: E.MINIO_BUCKET })))
  })
  test.after(() => app.$disconnect())
}
