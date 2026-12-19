import { AcademicCapIcon, BriefcaseIcon, MegaphoneIcon, PresentationChartBarIcon, UserGroupIcon } from '@heroicons/react/24/solid';
import { useState } from 'react';

// Avatar colours for people with no photo: fixed per person (by id), so everyone keeps "their" colour.
const COLOURS = ['bg-rose-500', 'bg-orange-500', 'bg-amber-500', 'bg-emerald-600', 'bg-teal-600', 'bg-sky-600', 'bg-indigo-500', 'bg-fuchsia-600'];
export const NAME_COLOURS = ['text-rose-600 dark:text-rose-400', 'text-orange-600 dark:text-orange-400', 'text-amber-700 dark:text-amber-400', 'text-emerald-700 dark:text-emerald-400', 'text-teal-700 dark:text-teal-400', 'text-sky-700 dark:text-sky-400', 'text-indigo-600 dark:text-indigo-400', 'text-fuchsia-700 dark:text-fuchsia-400'];

export const colourFor = (id, list = COLOURS) => list[Math.abs(Number(id) || 0) % list.length];

export function initials(name = '') {
    const parts = String(name).trim().split(/\s+/).filter(Boolean);
    return ((parts[0]?.[0] ?? '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase() || '?';
}

// The school's own groups each get a fixed picture, so a parent learns them by sight.
const SYSTEM_LOOK = {
    parents: { Icon: MegaphoneIcon, bg: 'bg-gold-500' },
    class: { Icon: AcademicCapIcon, bg: 'bg-sky-600' },
    staff: { Icon: BriefcaseIcon, bg: 'bg-brand-700' },
    teachers: { Icon: PresentationChartBarIcon, bg: 'bg-emerald-600' },
};

export function ChatAvatar({ id, name, photo, group = false, system = null, size = 48 }) {
    const [broken, setBroken] = useState(false);
    const style = { width: size, height: size, fontSize: Math.round(size * 0.38) };
    const look = system && SYSTEM_LOOK[system];
    if (look) {
        return (
            <span style={style} className={`flex shrink-0 items-center justify-center rounded-full text-white ${look.bg}`} aria-hidden="true">
                <look.Icon style={{ width: size * 0.5, height: size * 0.5 }} />
            </span>
        );
    }
    if (photo && !broken) {
        return <img src={photo} alt="" onError={() => setBroken(true)} style={style} className="shrink-0 rounded-full object-cover" />;
    }
    if (group) {
        return (
            <span style={style} className="flex shrink-0 items-center justify-center rounded-full bg-brand-600 text-white" aria-hidden="true">
                <UserGroupIcon style={{ width: size * 0.5, height: size * 0.5 }} />
            </span>
        );
    }
    return (
        <span style={style} className={`flex shrink-0 select-none items-center justify-center rounded-full font-semibold text-white ${colourFor(id)}`} aria-hidden="true">
            {initials(name)}
        </span>
    );
}

export function formatSize(bytes) {
    if (!bytes && bytes !== 0) return '';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1048576) return `${(bytes / 1024).toFixed(0)} KB`;
    return `${(bytes / 1048576).toFixed(bytes < 10485760 ? 1 : 0)} MB`;
}

export function formatDuration(sec) {
    const s = Math.max(0, Math.round(sec || 0));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

const sameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

export function timeOf(iso, lang) {
    return new Date(iso).toLocaleTimeString(lang, { hour: '2-digit', minute: '2-digit' });
}

/** Chat-list time: today -> 14:05, this week -> Mon, older -> 12/03/26. */
export function listTime(iso, lang) {
    if (!iso) return '';
    const d = new Date(iso);
    const now = new Date();
    if (sameDay(d, now)) return timeOf(iso, lang);
    const days = (now - d) / 86400000;
    if (days < 6) return d.toLocaleDateString(lang, { weekday: 'short' });
    return d.toLocaleDateString(lang, { day: '2-digit', month: '2-digit', year: '2-digit' });
}

/** Separator between days: Today / Yesterday / 12 March 2026. */
export function dayLabel(iso, lang, t) {
    const d = new Date(iso);
    const now = new Date();
    if (sameDay(d, now)) return t('chat.today');
    const y = new Date(now);
    y.setDate(now.getDate() - 1);
    if (sameDay(d, y)) return t('chat.yesterday');
    return d.toLocaleDateString(lang, { day: 'numeric', month: 'long', year: d.getFullYear() === now.getFullYear() ? undefined : 'numeric' });
}

export const isSameDay = (a, b) => sameDay(new Date(a), new Date(b));

/** One line describing a message, for the chat list and reply quotes. */
export function preview(m, t) {
    if (!m) return '';
    if (m.deleted) return t('chat.deleted_message');
    const label = { image: t('chat.kind_photo'), video: t('chat.kind_video'), audio: t('chat.kind_voice'), file: m.file_name || t('chat.kind_file') }[m.kind];
    if (label && m.body) return `${label}, ${m.body}`;
    return m.body || label || '';
}

/** ✓ sent, ✓✓ read. */
export function Ticks({ read, pending, failed, className = '' }) {
    if (failed) return <span className={`text-red-600 ${className}`} aria-label="!">!</span>;
    if (pending) {
        return (
            <svg viewBox="0 0 16 16" className={`h-3.5 w-3.5 ${className}`} aria-hidden="true">
                <circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" strokeWidth="1.5" />
                <path d="M8 4.5V8l2.2 1.4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
        );
    }
    return (
        <svg viewBox="0 0 20 14" className={`h-3.5 w-[18px] ${read ? 'text-sky-500 dark:text-sky-400' : ''} ${className}`} aria-hidden="true">
            <path d="M1.5 7.5l3.6 3.6L12.5 3.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
            {read && <path d="M7.6 11.1l.4.4L15.9 3.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />}
        </svg>
    );
}

export const csrfHeaders = () => ({ 'X-Requested-With': 'XMLHttpRequest' });
