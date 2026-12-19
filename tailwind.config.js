import defaultTheme from 'tailwindcss/defaultTheme';
import forms from '@tailwindcss/forms';

/** A colour scale whose steps read `--c-<name>-<step>` ("R G B"), so the school's chosen colours apply everywhere. */
const scale = (name, steps) => Object.fromEntries(steps.map((step) => [step, `rgb(var(--c-${name}-${step}) / <alpha-value>)`]));

/** @type {import('tailwindcss').Config} */
export default {
    // 'class' instead of the default 'media' -- lets users manually
    // toggle dark mode instead of only following the OS setting.
    darkMode: 'class',

    content: [
        './vendor/laravel/framework/src/Illuminate/Pagination/resources/views/*.blade.php',
        './storage/framework/views/*.php',
        './resources/views/**/*.blade.php',
        // .js too: shared class strings live in plain .js files (Components/ui/tokens.js). Tailwind only
        // generates classes it can see, so anything not matched here silently has no CSS.
        './resources/js/**/*.{js,jsx}',
    ],

    theme: {
        extend: {
            fontFamily: {
                // One Latin face for the whole app (Inter, the sign-in screens' and sidebar's font). Inter has
                // no Ge'ez letters, so Noto Sans Ethiopic follows it in EVERY stack: Amharic/Tigrinya text
                // then always renders in it, even on a screen that never sets `font-ethiopic` (the layouts
                // set that class from the live i18next language to make Ethiopic the first choice).
                sans:['Inter', '"Noto Sans Ethiopic"', ...defaultTheme.fontFamily.sans],
                ethiopic: ['"Noto Sans Ethiopic"', 'Inter', ...defaultTheme.fontFamily.sans],
                // Page titles (ui/Layout PageHeader) and the public marketing pages.
                display: ['"Playfair Display"', '"Noto Sans Ethiopic"', 'serif'],
            },
            colors: {
                // The brand/action colour is the school's deep forest green -- the colour of the sign-in
                // button, the sidebar's selected item and the crest's ring -- so a primary button looks the
                // same on every screen. It is far darker than the `emerald` used for "Paid"/"Present"
                // badges, and those badges always carry an icon and a word, so the two never get confused.
                // 600-900 are all >= 7:1 against white text.
                // The school's PRIMARY colour, chosen by the owner (Settings > Appearance). Every step is a CSS
                // variable filled in by App\Support\ThemePalette (defaults: forest green, in app.css), so
                // `bg-brand-700/50`-style opacity still works.
                brand: scale('brand', [50, 100, 200, 300, 400, 500, 600, 700, 800, 900]),
                // The app's neutrals, re-tinted from Tailwind's brown-grey `stone` to the same sage-grey
                // the sidebar and sign-in screens use (#2A3330 body text, #6B7570 muted, sand #F4F1EA),
                // so the ~250 files written with `stone-*` match the rest without being touched. Each step
                // is as dark as or darker than the stone step it replaces, so no text loses contrast.
                stone: {
                    50: '#F6F4EE', 100: '#EEECE5', 200: '#E1E2DB', 300: '#CBCFC8', 400: '#959E98',
                    500: '#67716C', 600: '#4E5853', 700: '#39433F', 800: '#26302C', 900: '#1A221F', 950: '#0F1613',
                },
                // The crest's brass -- the accent next to the forest green (icons, highlights, the ring
                // around the crest). Never a button colour or a status.
                // The SECONDARY colour (defaults to the crest's brass), same mechanism as `brand`.
                gold: scale('gold', [50, 100, 200, 300, 400, 500, 600, 700]),
                // The School of Paradise Hills' deep forest green -- the dark structural accent (the
                // sidebar rail, matching the public site's dark nav/footer) alongside the gold brand colour.
                // Never used for status/semantic meaning, only chrome, so it can't collide with `emerald`.
                forest: {
                    50: '#EAF2EE', 100: '#CFE3DA', 300: '#6FA88F', 500: '#1F5C47',
                    700: '#123F31', 800: '#0E3B2E', 900: '#082820', 950: '#051C16',
                },
            },
        },
    },

    plugins: [forms],
};
