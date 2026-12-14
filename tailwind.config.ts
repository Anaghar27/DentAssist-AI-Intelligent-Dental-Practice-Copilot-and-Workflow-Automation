import type { Config } from 'tailwindcss'

export default {
  content: [
    './components/**/*.{vue,ts}',
    './layouts/**/*.vue',
    './pages/**/*.vue',
    './app.vue',
    './error.vue',
  ],
  theme: {
    extend: {
      colors: {
        white: '#fffdf8',
        clay: '#a34e35',
        slate: {
          50: '#f8f5ee',
          100: '#eee9df',
          200: '#d6cec0',
          300: '#908776',
          400: '#6d766c',
          500: '#5d685e',
          600: '#526056',
          700: '#3d4b41',
          800: '#2c3d33',
          900: '#22332b',
          950: '#17261e',
        },
        teal: {
          50: '#eaf0e9',
          100: '#dce9df',
          200: '#bfdbc8',
          300: '#acd1b8',
          400: '#8cbb9d',
          500: '#56886a',
          600: '#3f6551',
          700: '#315540',
          800: '#284c3b',
          900: '#19382a',
          950: '#14291f',
        },
      },
      fontFamily: {
        editorial: ['Georgia', 'Times New Roman', 'serif'],
      },
      borderRadius: {
        DEFAULT: '0.25rem',
        md: '0.25rem',
        lg: '0.375rem',
      },
    },
  },
  plugins: [],
} satisfies Config
