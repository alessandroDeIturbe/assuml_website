import { redirect } from 'next/navigation'

// Vecchio indirizzo dell'editor dei due progetti storici (segnalibri): ora ogni progetto si modifica da /admin/progetti/<slug>
export default async function OldProjectEditor({ params }) {
  const { slug } = await params
  redirect(`/admin/progetti/${encodeURIComponent(slug)}`)
}
