import { prisma } from '@/lib/prisma'
import { adminSession } from '@/lib/adminguard'
import ShopPanel from '@/components/admin/ShopPanel'

export const metadata = { title: 'Shop — Admin ASSUML' }
export const dynamic = 'force-dynamic'

export default async function AdminShopPage() {
  await adminSession()
  const items = await prisma.shopItem.findMany({ orderBy: [{ order: 'asc' }, { createdAt: 'asc' }] }).catch(() => [])
  return <ShopPanel initialItems={items} />
}
