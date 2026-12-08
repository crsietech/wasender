/** @type {import('tailwindcss').Config} */
export default {
  content: [
    './index.html',
    './src/**/*.{js,ts,jsx,tsx}',
  ],
  theme: {
    extend: {
      colors: {
        // Light background palette (replaces old dark base)
        base: {
          950: '#f0f2f5',   // main bg (was near-black, now light gray)
          900: '#ffffff',   // card/panel bg
          800: '#f7f8fa',   // subtle panel bg
          700: '#e8eaed',   // borders / dividers
          600: '#d1d5db',   // stronger borders
          500: '#9ca3af',   // muted text
          400: '#6b7280',   // secondary text
          300: '#374151',   // primary text
          200: '#1f2937',   // strong text
          100: '#111827',   // headings
        },
        // WASender green brand palette (unchanged)
        brand: {
          50:  '#edfff4',
          100: '#d5ffea',
          200: '#aefdcf',
          300: '#70f9a8',
          400: '#2aec7b',
          500: '#00d158',
          600: '#00aa47',
          700: '#008538',
          800: '#036930',
          900: '#04562a',
          950: '#013016',
        },
        // Accent purple for campaigns/chatbot
        accent: {
          400: '#7c3aed',
          500: '#6d28d9',
          600: '#5b21b6',
        },
        // Warning orange
        warn: {
          400: '#d97706',
          500: '#b45309',
        },
        // Danger red
        danger: {
          400: '#dc2626',
          500: '#b91c1c',
          600: '#991b1b',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
        mono: ['JetBrains Mono', 'monospace'],
      },
      animation: {
        'slide-in': 'slideIn 0.2s ease-out',
        'fade-in': 'fadeIn 0.15s ease-out',
        'pulse-slow': 'pulse 2s cubic-bezier(0.4, 0, 0.6, 1) infinite',
      },
      keyframes: {
        slideIn: {
          '0%': { transform: 'translateX(-12px)', opacity: '0' },
          '100%': { transform: 'translateX(0)', opacity: '1' },
        },
        fadeIn: {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
      },
    },
  },
  plugins: [],
}
