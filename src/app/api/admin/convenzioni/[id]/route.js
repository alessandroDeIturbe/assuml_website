// PATCH /api/admin/convenzioni/[id] — modifica (validata) · DELETE — nasconde (active: false). Solo admin.
import { updateItem, archiveItem } from '@/lib/collectionapi'

export async function PATCH(req, { params }) {
  return updateItem(req, params, 'convention')
}

export async function DELETE(req, { params }) {
  return archiveItem(params, 'convention')
}
