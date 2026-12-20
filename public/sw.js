/*
 * School ERP offline mode (service worker).
 *
 * What it does
 *  - App files (/build/*: scripts, styles, fonts -- their names change with every build) and images are
 *    kept on the device after the first use, so pages draw without waiting for the network.
 *  - Pages (a full page load or an Inertia page visit) always try the internet first. If there is no
 *    connection, or it takes longer than NETWORK_WAIT_MS, the copy saved the last time that page opened is
 *    shown instead, and the open tabs are told so (the yellow "saved copy" bar in the layout).
 *  - Nothing is ever sent or saved offline: POST/PUT/DELETE always go to the server.
 *
 * Privacy
 *  - Saved pages are wiped when anyone signs in or out (including the 15-minute idle sign-out), and when
 *    the server answers with the login page (session over). The next person on a shared phone never sees
 *    the previous person's pages.
 *  - Downloads, PDFs, chat files, uploads and live-update traffic are never saved.
 *
 * Bump VERSION to drop every old cache on the next visit.
 */
const VERSION = 'v4';
const ASSETS = `assets-${VERSION}`;
const PAGES = `pages-${VERSION}`;
const NETWORK_WAIT_MS = 4000;
const MAX_PAGES = 60;

const NEVER = [
    /^\/broadcasting\//,
    /^\/storage\//,
    /^\/sanctum\//,
    /^\/chat\/.*\/(file|media|download)/,
    /\/(download|export|pdf|print|statement|receipt|csv|backup)(\/|$|\?)/,
    /\.(pdf|xlsx|csv|zip)$/,
];

self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', (event) => {
    event.waitUntil((async () => {
        const keys = await caches.keys();
        await Promise.all(keys.filter((k) => k !== ASSETS && k !== PAGES).map((k) => caches.delete(k)));
        await self.clients.claim();
    })());
});

// The person's language, for the "not saved on this phone" page (kept in the cache: a worker can be stopped
// and restarted at any time, so a plain variable would be forgotten).
const LANG_KEY = '/__offline-language';

self.addEventListener('message', (event) => {
    if (event.data === 'forget-pages') {
        event.waitUntil(caches.delete(PAGES));
    }
    if (event.data?.type === 'lang' && typeof event.data.locale === 'string') {
        event.waitUntil(caches.open(ASSETS).then((c) => c.put(LANG_KEY, new Response(event.data.locale))));
    }
});

const MISSING_TEXT = {
    en: ['No internet', 'This page has not been opened on this phone before, so there is no saved copy of it.', 'Pages you opened before still work.', 'Go back'],
    am: ['ኢንተርኔት የለም', 'ይህ ገጽ ከዚህ በፊት በዚህ ስልክ ስላልተከፈተ የተቀመጠ ቅጂ የለውም።', 'ከዚህ በፊት የከፈቷቸው ገጾች አሁንም ይሰራሉ።', 'ተመለስ'],
    om: ['Interneetiin hin jiru', 'Fuulli kun kanaan dura bilbila kana irratti waan hin banamneef garagalchi olkaa\'ame hin jiru.', 'Fuulonni kanaan dura banattan ammas ni hojjetu.', 'Duubatti deebi\'i'],
    ti: ['ኢንተርነት የለን', 'እዚ ገጽ ቅድሚ ሕጂ ኣብዚ ስልኪ ስለ ዘይተኸፍተ ዝተዓቀበ ቅዳሕ የብሉን።', 'ቅድሚ ሕጂ ዝኸፈትኩምዎም ገጻት ሕጂ\'ውን ይሰርሑ እዮም።', 'ተመለስ'],
};

async function missingPage() {
    const saved = await (await caches.open(ASSETS)).match(LANG_KEY);
    const lang = saved ? await saved.text() : 'en';
    const [title, body, hint, back] = MISSING_TEXT[lang] ?? MISSING_TEXT.en;
    const html = `<!DOCTYPE html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title>
<style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#f4efe6;font-family:system-ui,sans-serif;color:#143628}
main{max-width:26rem;margin:1rem;padding:2rem;background:#fff;border-radius:1rem;text-align:center;box-shadow:0 1px 3px rgba(20,54,40,.1)}
h1{font-size:1.5rem;margin:.5rem 0}p{font-size:1.05rem;line-height:1.5;color:#3d4a43}button{margin-top:1rem;min-height:48px;padding:0 1.5rem;border:0;border-radius:.75rem;background:#143628;color:#fff;font-size:1.05rem;font-weight:600}</style></head>
<body><main data-testid="offline-missing"><div style="font-size:2.5rem" aria-hidden="true">📶</div><h1>${title}</h1><p>${body}</p><p>${hint}</p>
<button type="button" onclick="history.length > 1 ? history.back() : location.assign('/')">${back}</button></main></body></html>`;
    return new Response(html, { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
}

async function tell(message) {
    const clients = await self.clients.matchAll({ type: 'window' });
    clients.forEach((c) => c.postMessage(message));
}

/** One cache entry per page AND per kind of answer (HTML, Inertia JSON, each partial reload). */
function pageKey(request, url) {
    const inertia = request.headers.get('X-Inertia') ? 'inertia' : 'html';
    const partial = request.headers.get('X-Inertia-Partial-Data') || '';
    const key = new URL(url.href);
    key.searchParams.set('__offline', `${inertia}:${partial}`);
    return key.href;
}

async function trimPages(cache) {
    const keys = await cache.keys();
    for (let i = 0; i < keys.length - MAX_PAGES; i++) {
        await cache.delete(keys[i]);
    }
}

async function networkFirst(event, request, url) {
    const cache = await caches.open(PAGES);
    const key = pageKey(request, url);

    const network = fetch(request).then(async (response) => {
        const landedOnLogin = response.redirected && new URL(response.url).pathname === '/login';
        if (landedOnLogin || url.pathname === '/login') {
            await caches.delete(PAGES);
        } else if (response.status === 200 && !response.redirected && response.type === 'basic') {
            await cache.put(key, response.clone());
            trimPages(cache);
        }
        return response;
    });
    network.catch(() => {}); // a failure is handled below; never an unhandled rejection

    // the device says it has no connection at all: do not wait, show the saved copy at once
    const wait = self.navigator && self.navigator.onLine === false ? 0 : NETWORK_WAIT_MS;
    const timeout = new Promise((resolve) => setTimeout(() => resolve('slow'), wait));

    try {
        const first = await Promise.race([network, timeout]);
        if (first !== 'slow') {
            return first;
        }
        const saved = await cache.match(key);
        if (saved) {
            event.waitUntil(network.catch(() => {}));
            tell({ type: 'offline-copy', url: url.pathname, reason: 'slow' });
            return saved;
        }
        if (wait === 0) {
            throw new Error('offline');
        }
        return await network;
    } catch (error) {
        const saved = await cache.match(key);
        if (saved) {
            tell({ type: 'offline-copy', url: url.pathname, reason: 'offline' });
            return saved;
        }
        // never opened here: a full page load gets the friendly page; an in-app (Inertia) visit is turned
        // into a full page load of the same address, which then gets that same page
        if (request.headers.get('Purpose') === 'prefetch') {
            throw error; // a hover preload simply fails; the real tap below gets the explanation
        }
        if (request.headers.get('X-Inertia')) {
            return new Response('', { status: 409, headers: { 'X-Inertia-Location': url.href } });
        }
        return missingPage();
    }
}

async function cacheFirst(request) {
    const cache = await caches.open(ASSETS);
    const saved = await cache.match(request);
    if (saved) {
        return saved;
    }
    const response = await fetch(request);
    if (response.ok) {
        cache.put(request, response.clone());
    }
    return response;
}

self.addEventListener('fetch', (event) => {
    const request = event.request;
    const url = new URL(request.url);

    if (url.origin !== self.location.origin) {
        return;
    }

    // signing in or out: forget every saved page before the request goes through
    if (request.method === 'POST' && (url.pathname === '/logout' || url.pathname === '/login')) {
        event.waitUntil(caches.delete(PAGES));
        return;
    }

    if (request.method !== 'GET' || NEVER.some((r) => r.test(url.pathname))) {
        return;
    }

    if (url.pathname.startsWith('/build/') || url.pathname.startsWith('/images/') || url.pathname === '/favicon.ico') {
        event.respondWith(cacheFirst(request));
        return;
    }

    const isPage = request.mode === 'navigate' || request.headers.get('X-Inertia');
    if (isPage) {
        event.respondWith(networkFirst(event, request, url));
    }
});
