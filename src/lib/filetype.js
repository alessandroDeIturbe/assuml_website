// Controllo contenuto vs tipo dichiarato (PDF/JPEG/PNG/WEBP). Non sostituisce la scansione antivirus.
const eq = (buf, off, bytes) => bytes.every((b, i) => buf[off + i] === b)
const ascii = (s) => [...s].map(c => c.charCodeAt(0))
export function matchesMagic(mime, buf) {
  switch (mime) {
    case 'application/pdf': return eq(buf, 0, ascii('%PDF-')) && buf.subarray(-1024).includes('%%EOF')
    case 'image/jpeg':      return eq(buf, 0, [0xff, 0xd8, 0xff])
    case 'image/png':       return eq(buf, 0, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
    case 'image/webp':      return eq(buf, 0, ascii('RIFF')) && eq(buf, 8, ascii('WEBP'))
    default:                return false
  }
}
