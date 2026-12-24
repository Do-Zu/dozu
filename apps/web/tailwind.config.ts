/* eslint-disable import/no-unresolved */
/* eslint-disable linebreak-style */
/* eslint-disable prettier/prettier */
/* eslint-disable @typescript-eslint/naming-convention */
import typography from '@tailwindcss/typography';
import type { Config } from 'tailwindcss';
import defaultTheme from 'tailwindcss/defaultTheme';
import tailwindcssAnimate from 'tailwindcss-animate';

const config: Config = {
    darkMode: ['class'],
    content: [
        './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
        './src/components/**/*.{js,ts,jsx,tsx,mdx}',
        './src/app/**/*.{js,ts,jsx,tsx,mdx}',
        './index.html',
    ],
    theme: {
        container: {
            center: true,
            padding: '2rem',
            screens: {
                '2xl': '1400px',
            },
        },
        extend: {
            // Size only, no line-height. Register new names in src/lib/utils.ts as well.
            fontSize: {
                '2xs': '11px',
                'sm-compact': '13px',
                md: '15px',
            },
            fontFamily: {
                sans: [
                    'var(--font-primary)',
                    'Inter',
                    'Segoe UI',
                    'Roboto',
                    'Helvetica Neue',
                    'Arial',
                    'Noto Sans',
                    'sans-serif',
                    'Apple Color Emoji',
                    'Segoe UI Emoji',
                    'Segoe UI Symbol',
                    ...defaultTheme.fontFamily.sans,
                ],
                geist: ['var(--font-geist)', 'Geist', 'sans-serif'],
                primary: ['var(--font-primary)', 'Inter', 'sans-serif'],
            },
            colors: {
                background: 'hsl(var(--background))',
                foreground: 'hsl(var(--foreground))',
                border: {
                    DEFAULT: 'hsl(var(--border))',
                    strong: 'hsl(var(--border-strong))',
                },
                input: 'hsl(var(--input))',
                ring: 'hsl(var(--ring))',
                card: {
                    DEFAULT: 'hsl(var(--card))',
                    foreground: 'hsl(var(--card-foreground))',
                },
                popover: {
                    DEFAULT: 'hsl(var(--popover))',
                    foreground: 'hsl(var(--popover-foreground))',
                },
                primary: {
                    DEFAULT: 'hsl(var(--primary))',
                    foreground: 'hsl(var(--primary-foreground))',
                },
                secondary: {
                    DEFAULT: 'hsl(var(--secondary))',
                    foreground: 'hsl(var(--secondary-foreground))',
                },
                surface: {
                    raised: 'hsl(var(--surface-raised))',
                },
                'body-foreground': 'hsl(var(--body-foreground))',
                'subtle-foreground': 'hsl(var(--subtle-foreground))',
                link: 'hsl(var(--link))',
                brand: {
                    DEFAULT: 'hsl(var(--brand))',
                    hover: 'hsl(var(--brand-hover))',
                    foreground: 'hsl(var(--brand-foreground))',
                },
                gradient: {
                    from: 'hsl(var(--gradient-from))',
                    to: 'hsl(var(--gradient-to))',
                    'from-hover': 'hsl(var(--gradient-from-hover))',
                    'to-hover': 'hsl(var(--gradient-to-hover))',
                },
                destructive: {
                    DEFAULT: 'hsl(var(--destructive))',
                    text: 'hsl(var(--destructive-text))',
                    foreground: 'hsl(var(--destructive-foreground))',
                    soft: 'hsl(var(--destructive-soft))',
                    'soft-foreground': 'hsl(var(--destructive-soft-foreground))',
                },
                success: {
                    DEFAULT: 'hsl(var(--success))',
                    text: 'hsl(var(--success-text))',
                    foreground: 'hsl(var(--success-foreground))',
                    soft: 'hsl(var(--success-soft))',
                    'soft-foreground': 'hsl(var(--success-soft-foreground))',
                },
                warning: {
                    DEFAULT: 'hsl(var(--warning))',
                    text: 'hsl(var(--warning-text))',
                    foreground: 'hsl(var(--warning-foreground))',
                    soft: 'hsl(var(--warning-soft))',
                    'soft-foreground': 'hsl(var(--warning-soft-foreground))',
                },
                info: {
                    border: 'hsl(var(--info-border))',
                    soft: 'hsl(var(--info-soft))',
                    'soft-foreground': 'hsl(var(--info-soft-foreground))',
                },
                muted: {
                    DEFAULT: 'hsl(var(--muted))',
                    foreground: 'hsl(var(--muted-foreground))',
                },
                accent: {
                    DEFAULT: 'hsl(var(--accent))',
                    foreground: 'hsl(var(--accent-foreground))',
                },
                chart: {
                    '1': 'hsl(var(--chart-1))',
                    '2': 'hsl(var(--chart-2))',
                    '3': 'hsl(var(--chart-3))',
                    '4': 'hsl(var(--chart-4))',
                    '5': 'hsl(var(--chart-5))',
                },
                gray: {
                    '100': 'hsl(var(--muted))',
                    '500': 'hsl(var(--muted-foreground))',
                    '900': 'hsl(var(--foreground))',
                },
                white: 'hsl(var(--background))',
                black: 'hsl(var(--foreground))',
                red: {
                    '500': 'hsl(var(--destructive))',
                },
                sidebar: {
                    DEFAULT: 'hsl(var(--sidebar-background))',
                    foreground: 'hsl(var(--sidebar-foreground))',
                    primary: 'hsl(var(--sidebar-primary))',
                    'primary-foreground': 'hsl(var(--sidebar-primary-foreground))',
                    accent: 'hsl(var(--sidebar-accent))',
                    'accent-foreground': 'hsl(var(--sidebar-accent-foreground))',
                    border: 'hsl(var(--sidebar-border))',
                    ring: 'hsl(var(--sidebar-ring))',
                },
            },
            borderRadius: {
                lg: 'var(--radius)',
                md: 'calc(var(--radius) - 2px)',
                sm: 'calc(var(--radius) - 4px)',
            },
            keyframes: {
                'accordion-down': {
                    from: {
                        height: '0',
                    },
                    to: {
                        height: 'var(--radix-accordion-content-height)',
                    },
                },
                'accordion-up': {
                    from: {
                        height: 'var(--radix-accordion-content-height)',
                    },
                    to: {
                        height: '0',
                    },
                },
                vibrate: {
                    '0%': {
                        transform: 'translate(0) scale(0.5)',
                    },
                    '20%': {
                        transform: 'translate(-2px, 2px) scale(1.2)',
                    },
                    '40%': {
                        transform: 'translate(-2px, -2px) scale(1.2)',
                    },
                    '60%': {
                        transform: 'translate(2px, 2px) scale(1.2)',
                    },
                    '80%': {
                        transform: 'translate(2px, -2px) scale(1.2)',
                    },
                    '100%': {
                        transform: 'translate(0) scale(1.5)',
                    },
                },
                'fade-in-up': {
                    '0%': {
                        opacity: '0',
                        transform: 'translateY(10px)',
                    },
                    '100%': {
                        opacity: '1',
                        transform: 'translateY(0)',
                    },
                },
                'fade-out-down': {
                    '0%': {
                        opacity: '1',
                        transform: 'translateY(0)',
                    },
                    '100%': {
                        opacity: '0',
                        transform: 'translateY(10px)',
                    },
                },
                'slide-in-right': {
                    '0%': {
                        transform: 'translateX(100%)',
                        opacity: '0',
                    },
                    '100%': {
                        transform: 'translateX(0)',
                        opacity: '1',
                    },
                },
                'slide-out-left': {
                    '0%': {
                        transform: 'translateX(0)',
                        opacity: '1',
                    },
                    '100%': {
                        transform: 'translateX(-100%)',
                        opacity: '0',
                    },
                },
                'collapsible-down': {
                    from: { height: '0' },
                    to: { height: 'var(--radix-collapsible-content-height)' },
                },
                'collapsible-up': {
                    from: { height: 'var(--radix-collapsible-content-height)' },
                    to: { height: '0' },
                },
            },
            animation: {
                'accordion-down': 'accordion-down 0.2s ease-out',
                'accordion-up': 'accordion-up 0.2s ease-out',
                vibrate: 'vibrate 0.5s linear infinite',
                'fade-in-up': 'fade-in-up 0.5s ease-out forwards',
                'fade-out-down': 'fade-out-down 0.5s ease-out forwards',
                'slide-in-right': 'slide-in-right 0.5s ease-out forwards',
                'slide-out-left': 'slide-out-left 0.5s ease-out forwards',
                'collapsible-down': 'collapsible-down 0.2s ease-out',
                'collapsible-up': 'collapsible-up 0.2s ease-out',
            },
        },
    },
    plugins: [tailwindcssAnimate, typography],
};

export default config;
