/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        navy: { DEFAULT: '#102E50', 50: '#EEF3F8', 100: '#D8E2EE', 200: '#B0C4DB', 300: '#7F9CBE', 400: '#4D739E', 500: '#2A5280', 600: '#1B3F68', 700: '#102E50', 800: '#0B223C', 900: '#071629' },
        ocean: { DEFAULT: '#007DA5', 50: '#E6F4F9', 100: '#C2E4F0', 200: '#8ACBE2', 300: '#4FB0D2', 400: '#1E97C0', 500: '#007DA5', 600: '#006A8C', 700: '#005570', 800: '#004056', 900: '#002B3A' },
        teal: { DEFAULT: '#00B8AE', 50: '#E5F8F7', 100: '#BFEFEC', 200: '#85E1DC', 300: '#48D1C9', 400: '#1CC4BB', 500: '#00B8AE', 600: '#009A92', 700: '#007B75', 800: '#005D58', 900: '#003F3C' },
        canvas: '#F4F7FA',
        ink: { DEFAULT: '#1B2A3A', soft: '#4A5B6D', muted: '#7A8A9B' },
        line: '#E3E9F0',
      },
      fontFamily: {
        heading: ['Montserrat', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        sans: ['Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        mono: ['ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
      },
      boxShadow: {
        card: '0 1px 2px rgba(16,46,80,0.06), 0 1px 3px rgba(16,46,80,0.04)',
        pop: '0 10px 30px -10px rgba(16,46,80,0.25), 0 4px 10px -4px rgba(16,46,80,0.12)',
      },
      fontSize: { '2xs': ['0.6875rem', { lineHeight: '1rem' }] },
      keyframes: {
        pulseRing: { '0%': { transform: 'scale(0.6)', opacity: '0.8' }, '100%': { transform: 'scale(2.2)', opacity: '0' } },
        slideIn: { '0%': { transform: 'translateY(8px)', opacity: '0' }, '100%': { transform: 'translateY(0)', opacity: '1' } },
      },
      animation: { pulseRing: 'pulseRing 1.8s ease-out infinite', slideIn: 'slideIn .2s ease-out' },
    },
  },
  plugins: [],
};
