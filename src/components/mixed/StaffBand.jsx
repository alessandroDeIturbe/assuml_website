import { SPECTRUM } from '@/lib/spectrum'

// Pentagramma con i 9 toni dello spettro come 9 note (puramente decorativo)
const LINES = [8, 19, 30, 41, 52]
const NOTE_Y = [41, 35.5, 38, 24.5, 30, 13.5, 19, 36, 8]

export default function StaffBand({ className = '' }) {
  return (
    <svg aria-hidden="true" focusable="false" viewBox="0 0 900 60" fill="none" className={className}>
      {LINES.map(y => <line key={y} x1="0" y1={y} x2="900" y2={y} stroke="currentColor" strokeWidth="1.5" />)}
      {NOTE_Y.map((cy, i) => {
        const cx = 70 + i * 98
        const up = cy >= 20
        return (
          <g key={i}>
            <line x1={up ? cx + 8 : cx - 8} y1={cy} x2={up ? cx + 8 : cx - 8} y2={up ? cy - 28 : cy + 28} stroke="currentColor" strokeWidth="1.5" />
            <ellipse cx={cx} cy={cy} rx="9" ry="6.5" transform={`rotate(-20 ${cx} ${cy})`} fill={SPECTRUM[i]} stroke="currentColor" strokeWidth="1.5" />
          </g>
        )
      })}
    </svg>
  )
}
