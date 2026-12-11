/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        // Brand colours are sampled from the WeReUse logo (blue #0880CD, green #4FB955). Every themed colour
        // is a CSS variable (src/index.css): the light values are the original palette, the dark theme swaps them.
        ink: { DEFAULT: 'rgb(var(--c-ink) / <alpha-value>)', soft: 'rgb(var(--c-ink-soft) / <alpha-value>)', faint: 'rgb(var(--c-ink-faint) / <alpha-value>)' },
        paper: 'rgb(var(--c-paper) / <alpha-value>)',
        line: 'rgb(var(--c-line) / <alpha-value>)',
        surface: 'rgb(var(--c-surface) / <alpha-value>)', // cards and panels: white in light mode, navy in dark mode
        scrim: '#0F1D2B', //       overlays behind dialogs and dark badges: the same in both themes
        blue: { 50: 'rgb(var(--c-blue-50) / <alpha-value>)', 100: 'rgb(var(--c-blue-100) / <alpha-value>)', 200: 'rgb(var(--c-blue-200) / <alpha-value>)', 300: 'rgb(var(--c-blue-300) / <alpha-value>)', 400: 'rgb(var(--c-blue-400) / <alpha-value>)', 500: 'rgb(var(--c-blue-500) / <alpha-value>)', 600: 'rgb(var(--c-blue-600) / <alpha-value>)', 700: 'rgb(var(--c-blue-700) / <alpha-value>)', 800: 'rgb(var(--c-blue-800) / <alpha-value>)', 900: 'rgb(var(--c-blue-900) / <alpha-value>)' },
        green: { 50: 'rgb(var(--c-green-50) / <alpha-value>)', 100: 'rgb(var(--c-green-100) / <alpha-value>)', 200: 'rgb(var(--c-green-200) / <alpha-value>)', 300: 'rgb(var(--c-green-300) / <alpha-value>)', 400: 'rgb(var(--c-green-400) / <alpha-value>)', 500: 'rgb(var(--c-green-500) / <alpha-value>)', 600: 'rgb(var(--c-green-600) / <alpha-value>)', 700: 'rgb(var(--c-green-700) / <alpha-value>)', 800: 'rgb(var(--c-green-800) / <alpha-value>)' },
        gold: {
          50: '#FFFAE6', 100: '#FFF1B8', 200: '#FFE680', 300: '#FFDC4D', 400: '#FFD700',
          500: '#E6BC00', 600: '#B8860B', 700: '#8A6508', 900: '#4A3600',
        },
        amber: { 50: 'rgb(var(--c-amber-50) / <alpha-value>)', 100: 'rgb(var(--c-amber-100) / <alpha-value>)', 600: 'rgb(var(--c-amber-600) / <alpha-value>)', 800: 'rgb(var(--c-amber-800) / <alpha-value>)' },
        coral: { 50: 'rgb(var(--c-coral-50) / <alpha-value>)', 100: 'rgb(var(--c-coral-100) / <alpha-value>)', 600: 'rgb(var(--c-coral-600) / <alpha-value>)', 800: 'rgb(var(--c-coral-800) / <alpha-value>)' },
        violet: { 50: 'rgb(var(--c-violet-50) / <alpha-value>)', 100: 'rgb(var(--c-violet-100) / <alpha-value>)', 200: 'rgb(var(--c-violet-200) / <alpha-value>)', 300: 'rgb(var(--c-violet-300) / <alpha-value>)', 500: '#8B5CF6', 700: '#6D28D9', 800: '#5B21B6', 900: '#4C1D95' },
      },
      // One typeface for everything keeps it calm; headings differ only by weight and size
      fontFamily: {
        display: ['"Figtree Variable"', 'ui-sans-serif', 'system-ui', '-apple-system', '"Segoe UI"', 'sans-serif'],
        sans: ['"Figtree Variable"', 'ui-sans-serif', 'system-ui', '-apple-system', '"Segoe UI"', 'sans-serif'],
      },
      borderRadius: { pass: '28px' },
      // the assistant button's icon turns half a circle when it is clicked
      keyframes: { 'turn-half': { from: { transform: 'rotate(-180deg)' }, to: { transform: 'rotate(0deg)' } } },
      animation: { 'turn-half': 'turn-half 0.35s ease-out' },
      boxShadow: {
        card: '0 1px 2px rgba(15, 29, 43, 0.04), 0 1px 3px rgba(15, 29, 43, 0.06)',
        pop: '0 10px 30px -10px rgba(15, 29, 43, 0.25), 0 2px 6px rgba(15, 29, 43, 0.06)',
      },
      backgroundImage: {
        // the logo's blue-to-green loop, used sparingly (a thin line, small accents)
        brand: 'linear-gradient(90deg, #0880CD 0%, #2F99DB 45%, #4FB955 100%)',
        'brand-soft': 'linear-gradient(135deg, #EAF5FC 0%, #F5F7FA 55%, #EDF8EE 100%)',
      },
    },
  },
  plugins: [],
};
