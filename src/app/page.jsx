import { prisma }        from '@/lib/prisma'
import TranslatedHome    from '@/components/TranslatedHome'
import Bacheca           from '@/components/Bacheca'

export const dynamic = 'force-dynamic'

async function getLatestAnnouncement() {
  try {
    return await prisma.announcement.findFirst({
      where:   { active: true },
      orderBy: { createdAt: 'desc' },
      select:  { title: true, title_en: true, body: true, body_en: true, createdAt: true },
    })
  } catch { return null }
}

// Dato reale mostrato in home: dispense approvate (null se il DB non risponde)
async function getNoteCount() {
  try { return await prisma.note.count({ where: { status: 'APPROVED' } }) } catch { return null }
}

export default async function HomePage() {
  const [announcement, noteCount] = await Promise.all([getLatestAnnouncement(), getNoteCount()])
  return (
    <>
      {/* Bacheca con polling realtime */}
      <div className="max-w-6xl mx-auto px-6">
        <Bacheca initial={announcement} />
      </div>

      {/* Contenuto tradotto (client component con LanguageContext) */}
      <TranslatedHome noteCount={noteCount} />
    </>
  )
}
