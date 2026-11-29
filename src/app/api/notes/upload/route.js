// src/app/api/notes/upload/route.js
import { NextResponse } from 'next/server'
import { nanoid } from 'nanoid'
import { prisma } from '@/lib/prisma'
import { auth } from '@/lib/auth'

// Solo PDF: il viewer (ProtectedNotesViewer, pdf.js) non apre le immagini. Le ricevute P2P accettano ancora le immagini (/pay).
const ALLOWED_TYPES = new Set(['application/pdf'])
const lim = (v, d) => (Number.isInteger(Number(v)) && Number(v) > 0 ? Number(v) : d)   // valore errato = default (mai "illimitato")
const MAX_PENDING = lim(process.env.NOTES_MAX_PENDING, 5)
const MAX_PER_DAY = lim(process.env.NOTES_MAX_PER_DAY, 10)

export async function POST(req) {
  // 1. Auth
  const session = await auth()
  if (!session?.user) {
    return NextResponse.json({ error: 'Non autenticato' }, { status: 401 })
  }

  // 2. Parse body
  let body
  try { body = await req.json() }
  catch { return NextResponse.json({ error: 'Body non valido' }, { status: 400 }) }

  const { title, description = '', price = 0, currency = 'CHF', fileName, contentType } = body

  if (!title?.trim())               return NextResponse.json({ error: 'Titolo obbligatorio' }, { status: 422 })
  if (!fileName || !contentType)    return NextResponse.json({ error: 'fileName e contentType obbligatori' }, { status: 422 })
  if (!ALLOWED_TYPES.has(contentType)) return NextResponse.json({ error: 'Tipo file non supportato' }, { status: 422 })
  if (typeof price !== 'number' || !Number.isFinite(price) || price < 0 || price > 1000) return NextResponse.json({ error: 'Prezzo non valido' }, { status: 422 })
  if (!['CHF', 'EUR'].includes(currency)) return NextResponse.json({ error: 'Valuta non supportata' }, { status: 422 })
  if (title.length > 200 || String(description).length > 5000) return NextResponse.json({ error: 'Titolo o descrizione troppo lunghi' }, { status: 422 })

  // 3. Risolvi CUID DB dalla email (BUG-13: session.user.id può non matchare User.id con JWT)
  const dbUser = await prisma.user.findUnique({
    where:  { email: session.user.email },
    select: { id: true },
  })
  if (!dbUser) return NextResponse.json({ error: 'Utente non trovato nel DB — rieffettua il login' }, { status: 401 })
  const dbUserId = dbUser.id

  // Object key univoco
  const ext     = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }[contentType]
  const fileKey = `notes/${dbUserId}/${nanoid(16)}.${ext}`

  // 5. Crea record Note, con quota per utente (ogni nota può ricevere un oggetto fino a 25 MiB: senza tetto = saturazione storage).
  // Advisory lock per utente: le richieste concorrenti non superano il limite. Default: 5 in attesa e 10 nelle ultime 24 h (~250 MiB/giorno/utente).
  const note = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${dbUserId}))`
    const [pending, today] = [
      await tx.note.count({ where: { authorId: dbUserId, status: 'PENDING_APPROVAL' } }),
      await tx.note.count({ where: { authorId: dbUserId, createdAt: { gte: new Date(Date.now() - 24 * 3600 * 1000) } } }),
    ]
    if (pending >= MAX_PENDING || today >= MAX_PER_DAY) return null
    return tx.note.create({
      data: {
        title:       title.trim(),
        description: String(description).trim(),
        fileKey,
        mimeType:    contentType,
        price:       parseFloat(price.toFixed(2)),
        currency,
        status:      'PENDING_APPROVAL',
        authorId:    dbUserId,
      },
      select: { id: true, status: true },
    })
  })
  if (!note) return NextResponse.json({ error: 'Limite di caricamenti raggiunto: attendi la moderazione o riprova domani' }, { status: 429 })

  const proxyUrl = `/api/storage/proxy?key=${encodeURIComponent(fileKey)}`

  return NextResponse.json({ noteId: note.id, proxyUrl }, { status: 201 })
}
