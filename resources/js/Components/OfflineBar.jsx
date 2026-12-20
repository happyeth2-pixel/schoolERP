import { router } from '@inertiajs/react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

/**
 * A thin yellow bar under the header that says, in plain words, when the phone has no internet, when the page
 * shown is the copy saved on this device (public/sw.js serves it when the network is missing or too slow), or
 * when something could not be sent. Hidden when all is well.
 *
 * The state lives here at module level, not in the component: every page draws its own layout, so a note set
 * while one page was loading must still be there when the next page's bar appears.
 */
const store = {
    online: typeof navigator === 'undefined' ? true : navigator.onLine,
    note: null, // 'saved' | 'not_sent' | null
    listeners: new Set(),
    set(patch) {
        Object.assign(store, patch);
        store.listeners.forEach((l) => l());
    },
};

if (typeof window !== 'undefined') {
    window.addEventListener('online', () => store.set({ online: true, note: null }));
    window.addEventListener('offline', () => store.set({ online: false }));
    navigator.serviceWorker?.addEventListener('message', (e) => {
        if (e.data?.type === 'offline-copy') store.set({ note: 'saved' });
    });
    // a new visit starts clean; the worker re-tags it if it answers from the saved copy
    router.on('start', () => store.set({ note: null }));
    router.on('exception', (event) => {
        const method = event.detail?.visit?.method;
        if (!navigator.onLine && method && method !== 'get') {
            store.set({ note: 'not_sent' });
            event.preventDefault?.();
        }
    });
}

/** Tell the offline worker the person's language, for its "not saved on this phone" page. */
export function shareLanguageWithWorker(locale) {
    navigator.serviceWorker?.controller?.postMessage({ type: 'lang', locale });
}

export default function OfflineBar() {
    const { t } = useTranslation();
    const [, redraw] = useState(0);

    useEffect(() => {
        const l = () => redraw((n) => n + 1);
        store.listeners.add(l);
        return () => store.listeners.delete(l);
    }, []);

    if (store.online && !store.note) return null;

    const text = store.note === 'not_sent' ? t('offline.not_sent')
        : store.note === 'saved' ? t('offline.saved_copy')
        : t('offline.offline');

    return (
        <div role="status" data-testid="offline-bar" className="sticky top-0 z-30 bg-amber-100 px-4 py-2 text-center text-sm font-semibold text-amber-950 dark:bg-amber-900/60 dark:text-amber-50">
            {text}
        </div>
    );
}
