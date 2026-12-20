// Fonts ship with the app (not from a font website), so pages draw at once even with weak or no internet.
import '@fontsource/inter/400.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/600.css';
import '@fontsource/inter/700.css';
import '@fontsource/inter/800.css';
import '@fontsource/noto-sans-ethiopic/400.css';
import '@fontsource/noto-sans-ethiopic/500.css';
import '@fontsource/noto-sans-ethiopic/700.css';
import '@fontsource/playfair-display/500.css';
import '@fontsource/playfair-display/600.css';
import '@fontsource/playfair-display/700.css';
import '@fontsource/playfair-display/800.css';
import '@fontsource/playfair-display/900.css';
import '../css/app.css';
import './bootstrap';

import { createInertiaApp, router } from '@inertiajs/react';
import { resolvePageComponent } from 'laravel-vite-plugin/inertia-helpers';
import { createRoot } from 'react-dom/client';
import { resetIdleClock } from './Components/IdleLogout';
import i18n from './i18n';
import { initNavHistory } from './navHistory';
import { initMonitoring, syncMonitoringUser, captureError } from './monitoring';
import { Component } from 'react';
import { applySchoolTheme, initTheme } from './theme';

initMonitoring();
initTheme();
initNavHistory();

// Offline mode (public/sw.js): pages opened before still show without internet. Service workers only run on
// https or localhost; anywhere else this is simply skipped. Not in `npm run dev`, where files change constantly.
if ('serviceWorker' in navigator && import.meta.env.PROD) {
    window.addEventListener('load', () => {
        navigator.serviceWorker.register('/sw.js').catch(() => {});
    });
}

// Inertia navigations after login never re-render app.blade.php's inline script (that only
// reflects who was signed in at the last FULL page load), so the pseudonymous actor Sentry
// reports errors under is instead kept current from Inertia's own shared props on every visit.
router.on('navigate', (event) => {
    syncMonitoringUser(event.detail.page.props.monitoringUserPseudonym);
    applySchoolTheme(event.detail.page.props.theme);
});
// a form that saves and comes back to the same page (Settings > Appearance) fires no 'navigate', so keep the
// school's colours and light/dark rule current after every successful visit too
router.on('success', (event) => applySchoolTheme(event.detail.page.props.theme));

// Menu links preload their page on hover / press (Inertia prefetch). After anything is saved
// (any non-GET visit), drop those preloaded copies so no page ever shows figures from before the save.
router.on('before', (event) => {
    if (event.detail.visit.method !== 'get' && !event.detail.visit.prefetch) {
        router.flushAll();
    }
});

// Back/forward never asks the server: Inertia re-shows its saved copy of the page. So going Back from Home
// onto the sign-in page used to SHOW the sign-in form to someone who was still signed in -- it looked like
// being logged out. When a sign-in page appears through Back/forward, ask the server for it again: its
// `guest` middleware sends a signed-in person straight to Home (replacing that history entry), and a
// genuinely signed-out person just gets a fresh form. Any time a sign-in page is shown, the next session
// also starts with a fresh inactivity clock (Components/IdleLogout.jsx).
const SIGN_IN_PAGES = ['Auth/Login', 'Auth/Portal'];
let historyMoveAt = 0;
window.addEventListener('popstate', () => { historyMoveAt = Date.now(); });
router.on('navigate', (event) => {
    if (!SIGN_IN_PAGES.includes(event.detail.page.component)) return;
    resetIdleClock();
    if (Date.now() - historyMoveAt < 3000) {
        historyMoveAt = 0;
        setTimeout(() => router.reload({ replace: true }), 0);
    }
});

const appName = import.meta.env.VITE_APP_NAME || 'Laravel';

/** Catches a page crash, reports it (when monitoring is on) and shows CrashFallback instead of a blank screen. */
class CrashGuard extends Component {
    state = { crashed: false };

    static getDerivedStateFromError() {
        return { crashed: true };
    }

    componentDidCatch(error, info) {
        captureError(error, info);
    }

    render() {
        return this.state.crashed ? <CrashFallback /> : this.props.children;
    }
}

/** Shown instead of a blank white screen if a page genuinely crashes. */
function CrashFallback() {
    return (
        <div className="flex min-h-screen items-center justify-center bg-stone-50 px-4 dark:bg-stone-900">
            <div className="max-w-sm text-center">
                <p className="text-lg font-semibold text-stone-900 dark:text-stone-100">Something went wrong.</p>
                <p className="mt-2 text-sm text-stone-500 dark:text-stone-400">
                    This has been reported. Reloading the page usually fixes it.
                </p>
                <button
                    type="button"
                    onClick={() => window.location.reload()}
                    className="mt-4 rounded-md bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-500"
                >
                    Reload
                </button>
            </div>
        </div>
    );
}

createInertiaApp({
    title: (title) => `${title} - ${appName}`,
    resolve: (name) =>
        resolvePageComponent(
            `./Pages/${name}.jsx`,
            import.meta.glob('./Pages/**/*.jsx'),
        ),
    setup({ el, App, props }) {
        const initialLocale = props.initialPage?.props?.locale;
        syncMonitoringUser(props.initialPage?.props?.monitoringUserPseudonym);

        const root = createRoot(el);
        const draw = () => root.render(
            <CrashGuard>
                <App {...props} />
            </CrashGuard>,
        );

        // Draw once the person's language is ready (instant for English; one small download otherwise).
        if (initialLocale && initialLocale !== 'en') {
            i18n.changeLanguage(initialLocale).finally(draw);
        } else {
            draw();
        }
    },
    progress: {
        color: '#4B5563',
    },
});
