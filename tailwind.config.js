/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{vue,js}'],
  theme: {
    extend: {
      colors: {
        honey: '#ffcf6b',
        'honey-deep': '#ffb347',
        cream: '#fff6e6',
        brown: '#8b5a2b',
        'brown-soft': '#a9754f',
        pink: '#ffb3c6',
        leaf: '#a8d5a2',
        milk: '#fffaf0',
      },
      fontFamily: {
        bear: ['Comic Sans MS', 'Segoe UI', 'PingFang SC', 'Microsoft YaHei', 'sans-serif'],
      },
      boxShadow: {
        paw: '0 10px 0 #c47d2c, 0 18px 28px rgba(139, 90, 43, 0.16)',
        'paw-sm': '0 5px 0 #c47d2c, 0 10px 18px rgba(139, 90, 43, 0.14)',
        honey: '0 18px 50px rgba(139, 90, 43, 0.18)',
        insetHoney: 'inset 0 4px 12px rgba(255, 255, 255, 0.6)',
      },
      borderRadius: {
        bear: '2rem',
        honey: '2.5rem',
      },
      animation: {
        floaty: 'floaty 5s ease-in-out infinite',
        wobble: 'wobble 4s ease-in-out infinite',
      },
      keyframes: {
        floaty: {
          '0%, 100%': { transform: 'translateY(0)' },
          '50%': { transform: 'translateY(-10px)' },
        },
        wobble: {
          '0%, 100%': { transform: 'rotate(-2deg)' },
          '50%': { transform: 'rotate(2deg)' },
        },
      },
    },
  },
  plugins: [],
}
