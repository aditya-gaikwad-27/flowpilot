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
          DEFAULT: '#1F3864',
          dark: '#16294A',
        },
        teal: {
          DEFAULT: '#0F7A8A',
          light: '#E6F2F4',
        },
        surface: {
          page: '#F7F9FC',
          card: '#FFFFFF',
          muted: '#EEF3F8',
          border: '#D9E2EC',
        },
        amber: {
          bg: '#FFF4E0',
          accent: '#E8A33D',
        },
        ink: {
          primary: '#1A202C',
          secondary: '#52606D',
          muted: '#829AB1',
        },
        status: {
          success: '#1E7E4F',
          warning: '#B7791F',
          danger: '#B42318',
        },
        mono: {
          text: '#7A1F3D',
          bg: '#FDF2F5',
        },
      },
      fontFamily: {
        sans: ['var(--font-inter)', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
      },
      borderRadius: {
        brand: '8px',
      },
    },
  },
  plugins: [],
};

export default config;
