import { adminSession } from '@/lib/adminguard'
import StoragePanel from '@/components/admin/StoragePanel'

export const metadata = { title: 'Storage — Admin ASSUML' }
export const dynamic = 'force-dynamic'

export default async function AdminStoragePage() {
  await adminSession()
  return <StoragePanel />
}
