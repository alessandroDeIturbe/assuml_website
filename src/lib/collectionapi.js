// API comuni delle voci admin (eventi, convenzioni, guida, comitato, shop): le route chiamano queste funzioni.
// Ognuna verifica il ruolo ADMIN per prima cosa; il corpo si legge con un tetto e si valida con lo schema di collections.mjs.
import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireAdmin } from '@/lib/auth'
import { readCapped } from '@/lib/adminutil.mjs'
import { KINDS, normalize } from '@/lib/collections.mjs'
import { ORDERABLE, ORDER_STEP } from '@/lib/reorder.mjs'

const MAX_BODY = 64 * 1024
const fail = (status, error) => NextResponse.json({ error }, { status })
const validId = (id) => typeof id === 'string' && id.length > 0 && id.length <= 64

// null = troppo grande, undefined = JSON non valido
async function readJson(req) {
  const bytes = await readCapped(req.body, MAX_BODY)
  if (!bytes) return null
  try { return JSON.parse(new TextDecoder().decode(bytes)) } catch { return undefined }
}

async function validBody(req, kind) {
  const b = await readJson(req)
  if (b === null) return { res: fail(413, 'Richiesta troppo grande') }
  if (b === undefined) return { res: fail(400, 'Body non valido') }
  const r = normalize(kind, b)
  return r.ok ? { data: r.data } : { res: fail(422, r.error) }
}

export async function createItem(req, kind) {
  const session = await requireAdmin()
  if (session instanceof Response) return session
  const { res, data } = await validBody(req, kind)
  if (res) return res
  const model = prisma[KINDS[kind].model]
  // le voci riordinabili nascono in fondo all'elenco
  if (Object.hasOwn(ORDERABLE, kind)) data.order = ((await model.aggregate({ _max: { order: true } }))._max.order ?? 0) + ORDER_STEP
  const item = await model.create({ data })
  return NextResponse.json(item, { status: 201 })
}

// PATCH a sostituzione completa: il modulo invia sempre tutti i campi
export async function updateItem(req, params, kind) {
  const session = await requireAdmin()
  if (session instanceof Response) return session
  const { id } = await params
  if (!validId(id)) return fail(404, 'Voce non trovata')
  const { res, data } = await validBody(req, kind)
  if (res) return res
  const model = prisma[KINDS[kind].model]
  const r = await model.updateMany({ where: { id }, data })
  if (r.count === 0) return fail(404, 'Voce non trovata')
  return NextResponse.json(await model.findUnique({ where: { id } }))
}

// DELETE = nasconde (active: false), come prima: nessuna cancellazione di dati
export async function archiveItem(params, kind) {
  const session = await requireAdmin()
  if (session instanceof Response) return session
  const { id } = await params
  if (!validId(id)) return fail(404, 'Voce non trovata')
  const r = await prisma[KINDS[kind].model].updateMany({ where: { id }, data: { active: false } })
  if (r.count === 0) return fail(404, 'Voce non trovata')
  return NextResponse.json({ ok: true })
}
