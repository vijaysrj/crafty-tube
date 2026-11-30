/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: { display: ['Fredoka', 'ui-rounded', 'system-ui', 'sans-serif'] },
      colors: {
        cream: '#FFF8EE',
        ink: '#3B2A4A',
        bubble: '#FF6FAE',
        sunny: '#FFC93C',
        mint: '#3DD6B5',
        sky: '#4EA8FF',
        grape: '#9B6BFF',
        tang: '#FF8A3D',
      },
      boxShadow: { pop: '0 6px 0 0 rgba(59,42,74,0.18)', popSm: '0 4px 0 0 rgba(59,42,74,0.16)' },
    },
  },
  plugins: [],
}
