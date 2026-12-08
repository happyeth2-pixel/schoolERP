import { router } from '@inertiajs/react';

// The header's Back button must never take a person out of the system -- not to the sign-in page, not to a
// blank tab, not out of the Android app. The browser will not say what the previous history entry is, so
// this keeps its own list of the app pages visited in this tab (sessionStorage, so it survives a reload):
//   * a normal visit adds a page, a `replace` visit (typing in a search box) swaps the last one,
//   * Back/forward moves along it.
// canGoBack() is true only when the previous entry is one of the app's own pages.

const KEY = 'nav:stack';
const read = () => { try { return JSON.parse(window.sessionStorage.getItem(KEY)) || []; } catch { return []; } };
const write = (stack) => { try { window.sessionStorage.setItem(KEY, JSON.stringify(stack.slice(-50))); } catch { /* storage blocked */ } };
const SIGN_IN_PAGES = ['Auth/Login', 'Auth/Portal'];

let popped = false;
let replacing = false;
let listeners = [];

export function canGoBack() {
    return read().length > 1;
}

export function onHistoryChange(fn) {
    listeners.push(fn);
    return () => { listeners = listeners.filter((l) => l !== fn); };
}

export function initNavHistory() {
    window.addEventListener('popstate', () => { popped = true; });
    router.on('before', (event) => { replacing = !!event.detail.visit.replace; });
    // "navigate" covers Back/forward and most visits, but not every one (the redirect to Home right after
    // signing in arrives as a replace visit without it), so finished visits are recorded too; recording the
    // same page twice changes nothing.
    const record = (event) => {
        const { url, component } = event.detail.page;
        const path = new URL(url, window.location.origin).pathname;
        let stack = read();

        if (SIGN_IN_PAGES.includes(component)) {
            stack = []; // nothing before signing in counts as "back"
        } else if (popped) {
            if (stack.length >= 2 && stack[stack.length - 2] === path) stack.pop();
            else if (stack[stack.length - 1] !== path) stack.push(path);
        } else if (replacing && stack.length) {
            stack[stack.length - 1] = path;
        } else if (stack[stack.length - 1] !== path) {
            stack.push(path);
        }

        popped = false;
        replacing = false;
        write(stack);
        listeners.forEach((l) => l());
    };
    router.on('navigate', record);
    router.on('success', record);
}
