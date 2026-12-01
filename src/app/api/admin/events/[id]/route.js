// PATCH /api/admin/events/[id] — modifica (validata) · DELETE — nasconde (active: false). Solo admin.
import { updateItem, archiveItem } from '@/lib/collectionapi'

export async function PATCH(req, { params }) {
  return updateItem(req, params, 'event')
}

export async function DELETE(req, { params }) {
  return archiveItem(params, 'event')
}
