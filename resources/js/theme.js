const STORAGE_KEY = 'theme';

export function getStoredTheme() {
    try {
        return localStorage.getItem(STORAGE_KEY);
    } catch {
        return null;
    }
}

export function applyTheme(theme) {
    const isDark = theme === 'dark';
    document.documentElement.classList.toggle('dark', isDark);
}

export function setTheme(theme) {
    try {
        localStorage.setItem(STORAGE_KEY, theme);
    } catch {
        // ignore -- private browsing / storage blocked, theme just won't persist
    }
    applyTheme(theme);
}

/**
 * Called once, as early as possible, before React mounts -- avoids a
 * flash of the wrong theme on load. Defaults to light (not the OS
 * preference) since the whole point of this toggle is manual control.
 */
export function initTheme() {
    applyTheme(window.__SCHOOL_THEME_MODE__ ?? (getStoredTheme() === 'dark' ? 'dark' : 'light'));
}

/** The owner fixed light or dark for everyone (Settings > Appearance): then the personal switch is hidden. */
export function schoolForcesMode() {
    return window.__SCHOOL_THEME_MODE__ === 'light' || window.__SCHOOL_THEME_MODE__ === 'dark';
}

let appliedVars = '';

/**
 * Keeps the school's colours and light/dark rule current between full page loads (app.blade.php sets them
 * on the first one): `theme` is the shared Inertia prop from App\Support\ThemePalette::forSchool().
 */
export function applySchoolTheme(theme) {
    if (!theme) return;
    const key = JSON.stringify(theme.vars);
    if (key !== appliedVars) {
        appliedVars = key;
        Object.entries(theme.vars ?? {}).forEach(([name, value]) => document.documentElement.style.setProperty(name, value));
    }
    window.__SCHOOL_THEME_MODE__ = theme.mode === 'light' || theme.mode === 'dark' ? theme.mode : undefined;
    applyTheme(window.__SCHOOL_THEME_MODE__ ?? (getStoredTheme() === 'dark' ? 'dark' : 'light'));
}
