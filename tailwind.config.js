/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: 'class',
  content: [
    './src/app/**/*.{js,jsx,ts,tsx}',
    './src/components/**/*.{js,jsx,ts,tsx}',
    './src/pages/**/*.{js,jsx,ts,tsx}',
  ],
  theme: {
    extend: {
      colors: {
        'brand-red':  '#FF4D4D',
        'brand-cyan': '#00CFCF',
        'brand-acid': '#AAFF00',
        // varianti scure per testo su sfondo chiaro (>= 4.5:1 su bianco)
        'ink-red':  '#C62828',
        'ink-cyan': '#00696B',
        'ink-acid': '#4D6B00',
      },
      backgroundImage: {
        'brand-gradient': 'linear-gradient(90deg, #FF4D4D 0%, #00CFCF 50%, #AAFF00 100%)',
      },
      fontFamily: {
        sans:    ['var(--font-sans)', 'Helvetica Neue', 'Arial', 'sans-serif'],
        display: ['var(--font-display)', 'Helvetica Neue', 'Arial', 'sans-serif'],
        // niente monospace: l'associazione usa solo Work Sans (testo) e Archivo (titoli)
        mono:    ['var(--font-sans)', 'Helvetica Neue', 'Arial', 'sans-serif'],
      },
      keyframes: {
        'fade-in': {
          from: { opacity: '0', transform: 'translateY(4px)' },
          to:   { opacity: '1', transform: 'translateY(0)' },
        },
      },
      animation: {
        'fade-in': 'fade-in 0.18s cubic-bezier(0.22,1,0.36,1) both',
      },
    },
  },
  plugins: [],
}
