/**
 * TerraCore — Tailwind config snippet
 * --------------------------------------------------------------------
 * Drop this into your tailwind.config.{js,ts} under `theme.extend`.
 * It maps the canonical brand tokens (also defined as CSS variables in
 * `colors_and_type.css`) to Tailwind utility classes:
 *
 *   bg-primary        →  #1B4332
 *   bg-accent         →  #D97706
 *   text-foreground   →  #0F3D2A
 *   bg-sidebar        →  #0D2A1F
 *   bg-success/100, text-success-700, ...
 *   rounded-card, shadow-card, etc.
 *
 * Recommended pairing: shadcn/ui — these names line up with shadcn's
 * `bg-primary`, `bg-accent`, `bg-background`, `bg-card`, `bg-destructive`.
 */

/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./src/**/*.{ts,tsx,js,jsx,html}"],
  theme: {
    extend: {
      colors: {
        // Brand
        primary: {
          DEFAULT: "#1B4332",
          hover:   "#285A44",
          active:  "#0F3D2A",
          foreground: "#FFFFFF",
          50:  "#EEF5F1",
          100: "#DCEBE2",
          200: "#BFD9CB",
          300: "#8FBDA3",
          400: "#5C9A78",
          500: "#3A7556",
          600: "#285A44",
          700: "#1B4332", // brand
          800: "#0F3D2A",
          900: "#0D2A1F",
          950: "#061812",
        },
        accent: {
          DEFAULT: "#D97706",
          hover:   "#B36110",
          active:  "#92500B",
          foreground: "#FFFFFF",
          50:  "#FEF6E8",
          100: "#FDEBD0",
          200: "#FCDDB4",
          300: "#F9C387",
          400: "#F4A752",
          500: "#ED8B1F",
          600: "#D97706", // brand
          700: "#B36110",
          800: "#92500B",
          900: "#6B3705",
        },

        // Surfaces (shadcn-compatible names)
        background: "#F9F7F4",
        foreground: "#0F3D2A",
        card:       { DEFAULT: "#FFFFFF", foreground: "#0F3D2A" },
        muted:      { DEFAULT: "#F4F2EE", foreground: "#5A615C" },
        border:     "#E5E7E1",
        input:      "#E5E7E1",
        ring:       "rgba(27, 67, 50, 0.22)",

        // Sidebar (custom, shadcn-style sub-namespace)
        sidebar: {
          DEFAULT: "#0D2A1F",
          foreground: "rgba(255,255,255,0.92)",
          muted:      "rgba(255,255,255,0.62)",
          active:     "rgba(217, 119, 6, 0.16)",
          accent:     "#D97706",
        },

        // Semantic
        success: {
          DEFAULT: "#4CAF50",
          50:  "#E8F5E9",
          100: "#E8F5E9",
          300: "#A5D6A7",
          500: "#4CAF50",
          700: "#2E7D32",
          900: "#1B5E20",
          foreground: "#1B5E20",
        },
        warning: {
          DEFAULT: "#FFC107",
          100: "#FFF8E1",
          300: "#FFE082",
          500: "#FFC107",
          700: "#B7791F",
          900: "#7A4F01",
          foreground: "#7A4F01",
        },
        destructive: {
          DEFAULT: "#F44336",
          100: "#FFEBEE",
          300: "#EF9A9A",
          500: "#F44336",
          700: "#C62828",
          900: "#7F1D1D",
          foreground: "#FFFFFF",
        },
        info: {
          DEFAULT: "#2196F3",
          100: "#E3F2FD",
          300: "#90CAF9",
          500: "#2196F3",
          700: "#1565C0",
          900: "#0D47A1",
          foreground: "#0D47A1",
        },
      },

      fontFamily: {
        sans:    ['Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        display: ['Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        mono:    ['JetBrains Mono', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },

      fontSize: {
        // [size, lineHeight]
        '2xs':  ['11px', '14px'],
        xs:     ['12px', '16px'],
        sm:     ['13px', '18px'],
        md:     ['14px', '20px'],
        base:   ['15px', '22px'],
        lg:     ['17px', '24px'],
        xl:     ['20px', '28px'],
        '2xl':  ['24px', '32px'],
        '3xl':  ['30px', '38px'],
        '4xl':  ['36px', '44px'],
        display:['56px', '60px'],
      },

      fontWeight: {
        regular:  '400',
        medium:   '500',
        semibold: '600',
        bold:     '700',
      },

      letterSpacing: {
        eyebrow:  '0.08em',
        tight:    '-0.01em',
        display:  '-0.02em',
      },

      // 4px base scale — Tailwind's default already does this, these are aliases for clarity
      spacing: {
        0:  '0',
        1:  '4px',
        2:  '8px',
        3:  '12px',
        4:  '16px',
        5:  '20px',
        6:  '24px',
        8:  '32px',
        10: '40px',
        12: '48px',
        16: '64px',
        20: '80px',
        24: '96px',
        32: '128px',
      },

      borderRadius: {
        none: '0',
        xs:   '4px',
        sm:   '6px',
        DEFAULT: '8px',
        md:   '8px',
        lg:   '10px',
        xl:   '14px',
        '2xl':'20px',
        card: '10px',
        pill: '9999px',
        full: '9999px',
      },

      boxShadow: {
        xs:    '0 1px 2px rgba(13, 42, 31, 0.04)',
        sm:    '0 1px 3px rgba(13, 42, 31, 0.06), 0 1px 2px rgba(13, 42, 31, 0.04)',
        DEFAULT:'0 1px 3px rgba(13, 42, 31, 0.06), 0 1px 2px rgba(13, 42, 31, 0.04)',
        md:    '0 4px 12px rgba(13, 42, 31, 0.08), 0 2px 4px rgba(13, 42, 31, 0.04)',
        lg:    '0 12px 32px rgba(13, 42, 31, 0.10), 0 4px 8px rgba(13, 42, 31, 0.04)',
        xl:    '0 24px 64px rgba(13, 42, 31, 0.16)',
        card:  '0 1px 3px rgba(13, 42, 31, 0.06), 0 1px 2px rgba(13, 42, 31, 0.04)',
        focus: '0 0 0 3px rgba(27, 67, 50, 0.22)',
      },

      transitionTimingFunction: {
        standard:    'cubic-bezier(0.2, 0, 0.1, 1)',
        emphasized:  'cubic-bezier(0.2, 0, 0, 1)',
      },
      transitionDuration: {
        fast: '120ms',
        base: '180ms',
        slow: '280ms',
      },
    },
  },
  plugins: [require('tailwindcss-animate')],
};
