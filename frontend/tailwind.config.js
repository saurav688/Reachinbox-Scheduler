/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        // Primary palette - Midnight Navy & Emerald Green
        'midnight': '#0F172A',
        'emerald': '#10B981',
        'emerald-dark': '#059669',
        'emerald-darker': '#047857',
        
        // Backgrounds
        'app-bg': '#F8FAFC',
        surface: '#FFFFFF',
        'nav-active': '#ECFDF5',
        
        // Text colors
        'text-primary': '#0F172A',
        'text-secondary': '#64748B',
        'text-muted': '#94A3B8',
        
        // Borders
        border: '#E2E8F0',
        
        // Status badges
        'scheduled-bg': '#FFF7ED',
        'scheduled-text': '#C2410C',
        'sent-bg': '#F1F5F9',
        'sent-text': '#475569',
        'success-bg': '#DCFCE7',
        'success-text': '#15803D',
        'rate-limited-bg': '#FEF3C7',
        'rate-limited-text': '#B45309',
        'error-bg': '#FEF2F2',
        'error-text': '#DC2626',
        'info-bg': '#EFF6FF',
        'info-text': '#2563EB',
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
      },
      borderRadius: {
        card: '8px',
        pill: '9999px',
      },
      spacing: {
        '18': '4.5rem',
      },
      fontSize: {
        'xs': ['12px', { lineHeight: '1.5' }],
        'sm': ['13px', { lineHeight: '1.5' }],
        'base': ['14px', { lineHeight: '1.5' }],
        'lg': ['16px', { lineHeight: '1.5' }],
        'xl': ['18px', { lineHeight: '1.4' }],
        '2xl': ['22px', { lineHeight: '1.3' }],
      },
    },
  },
  plugins: [],
}
