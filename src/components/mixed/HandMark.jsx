// Segno a mano (sottolineatura o cerchio) con bordo leggermente irregolare; decorativo
export default function HandMark({ variant = 'underline', className = '' }) {
  const id = `rough-${variant}`
  const circle = variant === 'circle'
  return (
    <svg aria-hidden="true" focusable="false" viewBox={circle ? '0 0 200 80' : '0 0 300 16'} fill="none"
      className={className} strokeLinecap="round" strokeLinejoin="round">
      <defs>
        <filter id={id}>
          <feTurbulence type="fractalNoise" baseFrequency="0.04" numOctaves="2" result="n" />
          <feDisplacementMap in="SourceGraphic" in2="n" scale="2.5" />
        </filter>
      </defs>
      <path filter={`url(#${id})`} stroke="currentColor" strokeWidth={circle ? 3 : 3.5}
        d={circle ? 'M20 40 C 20 12, 110 2, 170 22 S 190 70, 100 74 S 8 62, 26 28'
                  : 'M4 10 C 60 2, 120 14, 180 6 S 280 12, 296 5'} />
    </svg>
  )
}
