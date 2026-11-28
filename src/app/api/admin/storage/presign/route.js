import { NextResponse } from 'next/server'
import { requireAdmin }  from '@/lib/auth'

// DISMESSO: emetteva URL firmati con l'endpoint S3 (loopback in produzione: irraggiungibile dal browser e vietato esporre lo storage).
// Il download admin passa da /api/admin/storage/download (stream same-origin autenticato, attachment, nosniff, no-store).
export async function GET() {
  const session = await requireAdmin()
  if (session instanceof Response) return session
  return NextResponse.json({ error: 'Endpoint dismesso: usare /api/admin/storage/download' }, { status: 410, headers: { 'Cache-Control': 'no-store' } })
}
