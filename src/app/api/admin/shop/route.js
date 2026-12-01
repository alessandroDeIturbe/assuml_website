// POST /api/admin/shop — nuovo articolo dello shop (solo admin). La pagina /shop legge il DB direttamente.
import { createItem } from '@/lib/collectionapi'

export async function POST(req) {
  return createItem(req, 'shop')
}
