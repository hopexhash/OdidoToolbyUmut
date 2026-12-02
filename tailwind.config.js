/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  darkMode: ['class', '.tk-dark'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"ITSMTK Inter"', 'Inter', 'ui-sans-serif', 'system-ui', '-apple-system', '"Segoe UI"', 'sans-serif'],
        mono: ['"Cascadia Code"', 'Consolas', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
      },
      // Type scale (Inter). Use these names instead of pixel values so the hierarchy stays consistent.
      fontSize: {
        micro: ['12px', { lineHeight: '16px', letterSpacing: '0' }], // tiny meta: version, eyebrows, counters
        help: ['12.5px', { lineHeight: '18px', letterSpacing: '0' }], // helper text, hints, badges, tooltips
        body: ['14px', { lineHeight: '21px', letterSpacing: '-0.006em' }], // body copy, descriptions, labels
        control: ['15px', { lineHeight: '20px', letterSpacing: '-0.009em' }], // buttons, menu items, emphasised text
        input: ['16px', { lineHeight: '22px', letterSpacing: '-0.011em' }], // text typed in fields
        title: ['19px', { lineHeight: '26px', letterSpacing: '-0.017em' }], // section headings
        heading: ['24px', { lineHeight: '31px', letterSpacing: '-0.021em' }], // page headings
        lead: ['16px', { lineHeight: '26px', letterSpacing: '-0.011em' }], // intro paragraphs
        display: ['32px', { lineHeight: '38px', letterSpacing: '-0.024em' }], // install page hero only
      },
      colors: {
        // Values come from src/shared/tokens.css (CSS variables) — edit colours there.
        brand: Object.fromEntries([50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950].map((k) => [k, `rgb(var(--brand-${k}) / <alpha-value>)`])),
        ink: Object.fromEntries([25, 50, 100, 200, 300, 400, 500, 600, 700, 800, 850, 880, 900, 925, 950].map((k) => [k, `rgb(var(--ink-${k}) / <alpha-value>)`])),
        odido: Object.fromEntries(['cyan', 'yellow', 'coral', 'purple'].map((k) => [k, `rgb(var(--odido-${k}) / <alpha-value>)`])),
      },
      boxShadow: {
        window: '0 30px 80px -20px rgba(24, 24, 22, 0.28), 0 12px 32px -12px rgba(24, 24, 22, 0.16), 0 0 0 1px rgba(24,24,22,0.06)',
        card: '0 1px 2px rgba(24,24,22,0.04)',
        lift: '0 6px 20px -8px rgba(24,24,22,0.16), 0 2px 6px -2px rgba(24,24,22,0.06)',
        focus: '0 0 0 3px rgb(var(--brand-600) / 0.18)',
      },
      keyframes: {
        'tk-pop': { '0%': { opacity: 0, transform: 'scale(.96) translateY(8px)' }, '100%': { opacity: 1, transform: 'none' } },
        'tk-out': { '0%': { opacity: 1, transform: 'none' }, '100%': { opacity: 0, transform: 'scale(.97) translateY(6px)' } },
        'tk-fade': { '0%': { opacity: 0 }, '100%': { opacity: 1 } },
        'tk-rise': { '0%': { opacity: 0, transform: 'translateY(6px)' }, '100%': { opacity: 1, transform: 'none' } },
        'tk-drop': { '0%': { opacity: 0, transform: 'translateY(-4px) scale(.98)' }, '100%': { opacity: 1, transform: 'none' } },
        'tk-check': { '0%': { strokeDashoffset: 24 }, '100%': { strokeDashoffset: 0 } },
        'tk-pulse': { '0%': { boxShadow: '0 0 0 0 rgb(var(--brand-600) / .35)' }, '100%': { boxShadow: '0 0 0 12px rgb(var(--brand-600) / 0)' } },
      },
      animation: {
        'tk-pop': 'tk-pop .22s cubic-bezier(.2,.9,.25,1)',
        'tk-out': 'tk-out .16s ease-in forwards',
        'tk-fade': 'tk-fade .16s ease-out',
        'tk-rise': 'tk-rise .22s cubic-bezier(.2,.9,.25,1)',
        'tk-drop': 'tk-drop .14s ease-out',
        'tk-check': 'tk-check .35s ease-out .05s both',
        'tk-pulse': 'tk-pulse .9s ease-out 2',
      },
    },
  },
  plugins: [],
};
