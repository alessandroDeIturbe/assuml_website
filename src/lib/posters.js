// Manifesti astratti per le testate di pagina (SVG come data-URI), ispirati ai poster di Muller-Brockmann
const INK = '#0A0A0A'
const wrap = (body, defs = '') =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 600" preserveAspectRatio="xMaxYMid slice"><defs>${defs}</defs>${body}</svg>`

// cerchi sovrapposti: dove si incrociano il tono si scurisce (sovrastampa)
const circles = (a, b) =>
  [[170, 70, a], [230, 170, b], [170, 270, a], [230, 370, b], [170, 470, a], [230, 570, b]]
    .map(([x, y, c]) => `<circle cx="${x}" cy="${y}" r="100" fill="${c}" style="mix-blend-mode:multiply"/>`).join('')

// archi concentrici tagliati dal bordo
const arcs = () =>
  [[380, 60], [320, 32], [270, 18], [225, 9], [190, 4], [160, 2]]
    .map(([r, w]) => `<circle cx="500" cy="300" r="${r}" fill="none" stroke="${INK}" stroke-width="${w}"/>`).join('')

// barre di ritmo
const bars = (a, b) =>
  [[20, 34, 520, INK], [66, 12, 380, INK], [90, 60, 560, b], [162, 8, 300, INK], [182, 26, 440, INK], [220, 70, 580, b], [302, 14, 260, INK], [328, 40, 480, INK]]
    .map(([x, w, h, c]) => `<rect x="${x}" y="${600 - h}" width="${w}" height="${h}" fill="${c}" style="mix-blend-mode:multiply"/>`).join('')

// forme ritagliate con texture (puntinato, scacchi), come i poster jazz di Troxler
const cutDefs = `<pattern id="st" width="8" height="8" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1.5" fill="${INK}"/><circle cx="6" cy="6" r="1.5" fill="${INK}"/></pattern><pattern id="ck" width="20" height="20" patternUnits="userSpaceOnUse"><rect width="10" height="10" fill="${INK}"/><rect x="10" y="10" width="10" height="10" fill="${INK}"/></pattern>`
const cut = (a, b) =>
  `<path d="M60 80 C140 20 260 40 280 120 C300 200 200 230 210 300 C220 380 90 360 70 280 C50 200 20 140 60 80Z" fill="${INK}"/>` +
  `<path d="M180 330 C260 300 360 340 350 420 C340 500 230 520 170 480 C110 440 110 360 180 330Z" fill="url(#st)" stroke="${INK}" stroke-width="3"/>` +
  `<circle cx="120" cy="520" r="62" fill="url(#ck)"/>` +
  `<path d="M250 30 C330 10 390 60 380 140 C370 200 300 210 270 160 C240 110 220 50 250 30Z" fill="${b}" style="mix-blend-mode:multiply"/>`

// campo di mezzitoni: punti che crescono verso il centro
const dots = () => {
  let s = ''
  for (let i = 0; i < 17; i++) for (let j = 0; j < 25; j++) {
    const x = 12 + i * 24, y = 12 + j * 24
    const r = Math.max(0, 11 - Math.hypot(x - 230, y - 300) / 20)
    if (r > 0.6) s += `<circle cx="${x}" cy="${y}" r="${r.toFixed(1)}" fill="${INK}"/>`
  }
  return s
}

// onde a strisce
const waves = () =>
  Array.from({ length: 10 }, (_, i) => {
    const y = 40 + i * 58
    return `<path d="M-10 ${y} C90 ${y - 50} 150 ${y + 50} 220 ${y} S360 ${y - 50} 420 ${y}" fill="none" stroke="${INK}" stroke-width="14"/>`
  }).join('')

const KIND = {
  '/associazione': 'circles', '/eventi': 'bars', '/cisiamo': 'arcs', '/ramificazioni': 'cut', '/shop': 'dots',
  '/appunti': 'waves', '/convenzioni': 'circles', '/guida': 'arcs', '/sostienici': 'cut', '/contatti': 'bars',
  '/privacy': 'dots', '/termini': 'waves',
}

// a = tono della pagina, b = tono vicino
export function posterUri(pathname = '/', a = '#00CFCF', b = '#13DEC1') {
  const key = Object.keys(KIND).find(r => pathname === r || pathname.startsWith(r + '/'))
  const kind = key ? KIND[key] : 'dots'
  const body = { circles, arcs, bars, cut, dots, waves }[kind](a, b)
  return `url("data:image/svg+xml,${encodeURIComponent(wrap(body, kind === 'cut' ? cutDefs : ''))}")`
}
