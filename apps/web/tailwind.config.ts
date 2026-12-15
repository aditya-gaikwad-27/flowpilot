import type { Config } from 'tailwindcss';

const config: Config = {
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        navy: {
          DEFAULT: '#183059',
          dark: '#0D1B35',
          mid: '#1E3A6E',
        },
        teal: {
          DEFAULT: '#0F7A8A',
          bright: '#14B8C4',
          light: '#E6F5F7',
        },
        surface: {
          page: '#F3F6FB',
          card: '#FFFFFF',
          muted: '#EEF3F9',
          border: '#DCE5F0',
        },
        amber: {
          bg: '#FFF6E5',
          accent: '#E8A33D',
        },
        ink: {
          primary: '#0F172A',
          secondary: '#475569',
          muted: '#64748B',
        },
        status: {
          success: '#15803D',
          warning: '#B45309',
          danger: '#B91C1C',
        },
        mono: {
          text: '#881337',
          bg: '#FFF1F2',
        },
      },
      fontFamily: {
        sans: ['var(--font-inter)', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
      },
      borderRadius: {
        brand: '10px',
      },
      boxShadow: {
        card: '0 4px 24px -4px rgba(13, 27, 53, 0.06), 0 1px 3px rgba(13, 27, 53, 0.04)',
        'card-hover': '0 12px 32px -6px rgba(13, 27, 53, 0.12), 0 2px 6px rgba(15, 122, 138, 0.08)',
        'glow-teal': '0 6px 20px -2px rgba(15, 122, 138, 0.35)',
      },
    },
  },
  plugins: [],
};

export default config;
