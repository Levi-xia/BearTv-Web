/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{vue,js}'],
  theme: {
    extend: {
      colors: {
        ui: {
          canvas: 'rgb(var(--beartv-bg) / <alpha-value>)',
          surface: 'rgb(var(--beartv-surface) / <alpha-value>)',
          elevated: 'rgb(var(--beartv-elevated) / <alpha-value>)',
          text: 'rgb(var(--beartv-text) / <alpha-value>)',
          muted: 'rgb(var(--beartv-muted) / <alpha-value>)',
          accent: 'rgb(var(--beartv-accent) / <alpha-value>)',
          cyan: 'rgb(var(--beartv-cyan) / <alpha-value>)',
          ink: 'rgb(var(--beartv-ink) / <alpha-value>)',
          danger: 'rgb(var(--beartv-danger) / <alpha-value>)',
          success: 'rgb(var(--beartv-success) / <alpha-value>)',
          warning: 'rgb(var(--beartv-warning) / <alpha-value>)',
        },
      },
      fontFamily: {
        sans: ['PingFang SC', 'HarmonyOS Sans SC', 'Microsoft YaHei', 'Noto Sans CJK SC', 'sans-serif'],
        bear: ['PingFang SC', 'HarmonyOS Sans SC', 'Microsoft YaHei', 'Noto Sans CJK SC', 'sans-serif'],
      },
      boxShadow: {
        'ui-card': '0 18px 48px rgba(0, 0, 0, 0.3)',
        'ui-soft': '0 8px 24px rgba(0, 0, 0, 0.2)',
        glow: '0 12px 36px rgba(78, 168, 255, 0.24)',
      },
      borderRadius: {
        ui: '0.875rem',
        card: '1.25rem',
        panel: '1.5rem',
      },
      animation: {
        'soft-pulse': 'soft-pulse 1.8s ease-in-out infinite',
      },
    },
  },
  plugins: [],
}
