// I 9 toni intermedi del gradiente del logo (#FF4D4D -> #00CFCF -> #AAFF00), interpolati in OKLCH.
// Tutti reggono testo nero (#0A0A0A) con contrasto >= 7:1.
export const SPECTRUM = ['#FF4D4D', '#DB8809', '#ADAD00', '#53C97C', '#00CFCF', '#13DEC1', '#0CEFA7', '#61FA78', '#AAFF00']

// Un tono per rotta, in ordine di navbar: due pagine vicine nel menu sono sempre toni vicini, mai uguali.
const ROUTE_TONE = {
  '/associazione': 0, '/eventi': 1, '/cisiamo': 2, '/ramificazioni': 3, '/shop': 4,
  '/appunti': 5, '/convenzioni': 6, '/guida': 7, '/sostienici': 8,
  '/contatti': 1, '/privacy': 5, '/termini': 6,
}

export function toneFor(pathname = '/') {
  const key = Object.keys(ROUTE_TONE).find(r => pathname === r || pathname.startsWith(r + '/'))
  return key === undefined ? SPECTRUM[4] : SPECTRUM[ROUTE_TONE[key]]
}

// Tono della pagina e tono vicino (per la sovrastampa a registro sfalsato)
export function tonesFor(pathname = '/') {
  const key = Object.keys(ROUTE_TONE).find(r => pathname === r || pathname.startsWith(r + '/'))
  const i = key === undefined ? 4 : ROUTE_TONE[key]
  return [SPECTRUM[i], SPECTRUM[i === SPECTRUM.length - 1 ? i - 1 : i + 1]]
}
