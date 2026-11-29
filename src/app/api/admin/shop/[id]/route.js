// PATCH /api/admin/shop/[id] — modifica (validata) · DELETE — archivia (active: false). Solo admin.
import { updateItem, archiveItem } from '@/lib/collectionapi'

export async function PATCH(req, { params }) {
  return updateItem(req, params, 'shop')
}

export async function DELETE(req, { params }) {
  return archiveItem(params, 'shop')
}
