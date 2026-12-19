/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  darkMode: 'media',
  theme: {
    extend: {
      colors: {
        primary: {
          50: '#eef7f4', 100: '#d7ece4', 200: '#b0d9cb', 300: '#7fc0ac',
          400: '#4fa48c', 500: '#2f8a72', 600: '#1f6e5c', 700: '#1a584a',
          800: '#16463c', 900: '#123a32',
        },
        accent: {
          50: '#fdf6ec', 100: '#f9e8cd', 300: '#ecc07f', 500: '#dd9a2b',
          700: '#a5651a',
        },
      },
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        display: ['Sora', 'Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
      },
    },
  },
  plugins: [],
};
