// Link alla console dello storage mostrato nell'admin SOLO se configurato in modo esplicito (NEXT_PUBLIC_MINIO_CONSOLE) e raggiungibile da un browser remoto.
// Niente default: lo storage resta su loopback e non va esposto; un link a localhost/127.x/.local sarebbe rotto da remoto (o punterebbe al PC dell'admin).
// Rifiuta: schemi non http(s), URL con credenziali, loopback/0.0.0.0/link-local/.localhost/.local. Reti private (10.x, 192.168.x) restano ammesse solo se configurate di proposito.
export function consoleLink(raw) {
  if (typeof raw !== 'string' || !raw.trim()) return null
  let u
  try { u = new URL(raw.trim()) } catch { return null }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return null
  if (u.username || u.password) return null
  const h = u.hostname.toLowerCase().replace(/^\[|\]$/g, '')
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local')) return null
  if (h === '::1' || h === '::' || h === '0.0.0.0' || /^127\./.test(h) || /^169\.254\./.test(h)) return null
  return u.href
}
