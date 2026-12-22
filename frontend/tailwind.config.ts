import type { Config } from 'tailwindcss';

const config: Config = {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', 'sans-serif']
      },
      colors: {
        primary: {
          50: '#EEF2FF',
          100: '#E0E7FF',
          500: '#6366F1',
          600: '#4F46E5',
          700: '#4338CA'
        },
        success: {
          50: '#F0FDF4',
          600: '#16A34A',
          700: '#15803D'
        },
        warning: {
          50: '#FFFBEB',
          600: '#D97706',
          700: '#B45309'
        },
        danger: {
          50: '#FEF2F2',
          600: '#DC2626',
          700: '#B91C1C'
        }
      },
      borderRadius: {
        card: '12px'
      }
    }
  },
  plugins: []
};

export default config;
