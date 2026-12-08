import Modal from '@/Components/Modal';
import { Button } from '@/Components/ui';
import { ClockIcon } from '@heroicons/react/24/outline';
import { router, usePage } from '@inertiajs/react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

// Signs a person out after `idleLogoutMinutes` (config/session.php) with nobody touching the screen or
// keyboard. Only real input counts -- taps, typing, scrolling, mouse movement -- because the app's own
// background polling (notifications) keeps the SERVER session alive by itself, so the server cannot tell
// an abandoned screen from a busy one. The last-activity time lives in localStorage, so:
//   * every open tab shares it (working in one tab keeps the others signed in), and
//   * a phone that was locked or an app that was closed is checked the moment it comes back.
// One minute before the end a large "I'm still here" warning appears; ignoring it signs the person out
// and the sign-in page says why. The sign-in pages clear the stored time (resetIdleClock), so a new
// session always starts with a full allowance.

export const IDLE_KEY = 'idle:lastActivity';
const KEY = IDLE_KEY;
const WARN_SECONDS = 60;
const now = () => Date.now();
const readLast = () => Number(window.localStorage.getItem(KEY)) || now();

/** Called by the sign-in pages: whoever signs in next starts with a fresh clock. */
export function resetIdleClock() {
    try { window.localStorage.removeItem(KEY); } catch { /* storage blocked: nothing to reset */ }
}

export default function IdleLogout() {
    const { t } = useTranslation();
    const { idleLogoutMinutes } = usePage().props;
    const limitMs = (Number(idleLogoutMinutes) || 0) * 60 * 1000;
    const [secondsLeft, setSecondsLeft] = useState(null); // null = no warning showing
    const leaving = useRef(false);
    const lastWrite = useRef(0);

    const touch = useCallback(() => {
        // throttled: one write every 5 seconds is plenty for a minutes-long limit
        if (now() - lastWrite.current < 5000) return;
        lastWrite.current = now();
        window.localStorage.setItem(KEY, String(now()));
    }, []);

    const stay = () => {
        lastWrite.current = 0;
        touch();
        setSecondsLeft(null);
    };

    useEffect(() => {
        if (!limitMs) return undefined;
        leaving.current = false;

        const signOut = () => {
            if (leaving.current) return;
            leaving.current = true;
            window.localStorage.removeItem(KEY);
            router.post(route('logout'), { idle: 1 });
        };

        const check = () => {
            const idle = now() - readLast();
            if (idle >= limitMs) signOut();
            else if (idle >= limitMs - WARN_SECONDS * 1000) setSecondsLeft(Math.ceil((limitMs - idle) / 1000));
            else setSecondsLeft(null);
        };

        // start the clock for a fresh session (the sign-in page cleared it)
        if (!window.localStorage.getItem(KEY)) window.localStorage.setItem(KEY, String(now()));

        const onActivity = () => { if (!leaving.current) touch(); };
        const events = ['pointerdown', 'keydown', 'wheel', 'touchstart', 'scroll', 'mousemove'];
        events.forEach((e) => window.addEventListener(e, onActivity, { passive: true, capture: true }));
        const onVisible = () => { if (document.visibilityState === 'visible') check(); };
        document.addEventListener('visibilitychange', onVisible);
        window.addEventListener('focus', check);

        check();
        const timer = window.setInterval(check, 1000);
        return () => {
            window.clearInterval(timer);
            events.forEach((e) => window.removeEventListener(e, onActivity, { capture: true }));
            document.removeEventListener('visibilitychange', onVisible);
            window.removeEventListener('focus', check);
        };
    }, [limitMs, touch]);

    if (!limitMs) return null;

    return (
        <Modal show={secondsLeft !== null} maxWidth="md" onClose={stay}>
            <div className="p-6 text-center" data-testid="idle-warning" role="alertdialog" aria-labelledby="idle-title">
                <ClockIcon className="mx-auto h-12 w-12 text-gold-600" aria-hidden="true" />
                <h2 id="idle-title" className="mt-3 text-xl font-bold text-stone-900 dark:text-stone-100">{t('idle.title')}</h2>
                <p className="mt-2 text-base text-stone-700 dark:text-stone-300">{t('idle.body', { count: secondsLeft ?? 0 })}</p>
                <div className="mt-6">
                    <Button fullWidth onClick={stay} data-testid="idle-stay">{t('idle.stay')}</Button>
                </div>
            </div>
        </Modal>
    );
}
