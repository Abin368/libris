import type { Config } from 'tailwindcss';

export default {
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        canvas: 'rgb(11 11 11 / <alpha-value>)',
        surface: 'rgb(21 21 21 / <alpha-value>)',
        elevated: 'rgb(29 29 29 / <alpha-value>)',
        accent: {
          DEFAULT: 'rgb(255 212 0 / <alpha-value>)',
          hover: 'rgb(255 227 77 / <alpha-value>)',
        },
        secondary: 'rgb(184 184 184 / <alpha-value>)',
        muted: 'rgb(133 133 133 / <alpha-value>)',
        border: 'rgb(48 48 48 / <alpha-value>)',
        // Legacy aliases used across existing pages
        paper: 'rgb(11 11 11 / <alpha-value>)',
        ink: 'rgb(255 255 255 / <alpha-value>)',
        teal: {
          DEFAULT: 'rgb(255 212 0 / <alpha-value>)',
          deep: 'rgb(255 227 77 / <alpha-value>)',
        },
        mist: 'rgb(133 133 133 / <alpha-value>)',
      },
      fontSize: {
        xs: ['0.8125rem', { lineHeight: '1.4' }],
        sm: ['0.9375rem', { lineHeight: '1.5' }],
        base: ['1.0625rem', { lineHeight: '1.65' }],
        lg: ['1.1875rem', { lineHeight: '1.55' }],
        xl: ['1.375rem', { lineHeight: '1.4' }],
        '2xl': ['1.625rem', { lineHeight: '1.3' }],
        '3xl': ['2rem', { lineHeight: '1.2' }],
        '4xl': ['2.5rem', { lineHeight: '1.15' }],
        '5xl': ['3.25rem', { lineHeight: '1.1' }],
        '6xl': ['4rem', { lineHeight: '1.05' }],
        '7xl': ['4.75rem', { lineHeight: '1.02' }],
      },
      boxShadow: {
        glow: '0 0 60px rgba(255, 212, 0, 0.18)',
        'glow-sm': '0 0 28px rgba(255, 212, 0, 0.12)',
      },
    },
  },
  plugins: [],
} satisfies Config;
