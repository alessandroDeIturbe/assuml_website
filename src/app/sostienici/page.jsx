import { prisma } from '@/lib/prisma'
import { getLang } from '@/lib/lang'
import { tFor } from '@/lib/dict'
import { SUPPORT_SLUG, supportView } from '@/lib/sostienici.mjs'
import SostieniciClient from './SostieniciClient'

export const metadata = { title: 'Sostienici — ASSUML' }
export const dynamic = 'force-dynamic'

// Server: legge quote e testo del pop-up dalla riga Project 'sostienici' (dashboard /admin/sostienici); senza riga, i testi dei dizionari
export default async function SostieniciPage() {
  const lang = await getLang()
  const row = await prisma.project.findUnique({ where: { slug: SUPPORT_SLUG }, select: { content: true } }).catch(() => null)
  return <SostieniciClient support={supportView(row?.content, lang, tFor(lang))} />
}
