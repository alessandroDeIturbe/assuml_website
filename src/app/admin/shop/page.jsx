import { prisma } from '@/lib/prisma'
import { adminSession } from '@/lib/adminguard'
import { versionStamp } from '@/lib/statuto.mjs'
import { SHOP_SLUG, normalizeShopSettings } from '@/lib/shop.mjs'
import ShopPanel from '@/components/admin/ShopPanel'
import ShopSettingsPanel from '@/components/admin/ShopSettingsPanel'

export const metadata = { title: 'Shop — Admin ASSUML' }
export const dynamic = 'force-dynamic'

export default async function AdminShopPage() {
  await adminSession()
  const [items, row] = await Promise.all([
    prisma.shopItem.findMany({ orderBy: [{ order: 'asc' }, { createdAt: 'asc' }] }).catch(() => []),
    prisma.project.findUnique({ where: { slug: SHOP_SLUG } }),
  ])
  return (
    <>
      <ShopPanel initialItems={items} />
      <ShopSettingsPanel initial={normalizeShopSettings(row?.content).value} initialUpdatedAt={versionStamp(row)} />
    </>
  )
}
