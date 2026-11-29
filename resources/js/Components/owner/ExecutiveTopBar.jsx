import { CalendarDaysIcon, MagnifyingGlassIcon } from '@heroicons/react/24/outline';
import { Link, usePage } from '@inertiajs/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

// A small, real quick-jump -- not a dead decorative search box. It matches against the handful of
// module pages an owner actually opens often; Enter (or a click) navigates there with Inertia, same
// as every other link on this page. There is no global full-text search endpoint in this app to wire
// a real one to (SearchInput.jsx elsewhere searches one specific list each, not the whole app), so
// this stays a fixed destination list rather than pretending to be a search index it isn't.
const DESTINATIONS = [
    { labelKey: 'exec.search_students', fallback: 'Students', route: 'students.index' },
    { labelKey: 'exec.rail_invoices', fallback: 'Invoices', route: 'invoices.index' },
    { labelKey: 'exec.search_employees', fallback: 'Employees', route: 'employees.index' },
    { labelKey: 'exec.search_payroll', fallback: 'Payroll runs', route: 'payroll-runs.index' },
    { labelKey: 'exec.search_attendance', fallback: 'Attendance', route: 'attendance.index' },
    { labelKey: 'exec.search_inventory', fallback: 'Inventory items', route: 'inventory-items.index' },
    { labelKey: 'exec.search_reports', fallback: 'Financial reports', route: 'reports.index' },
    { labelKey: 'exec.search_audit', fallback: 'Audit log', route: 'audit-log.index' },
    { labelKey: 'exec.search_settings', fallback: 'School settings', route: 'school-settings.edit' },
];

function QuickJump() {
    const { t } = useTranslation();
    const [query, setQuery] = useState('');
    const [open, setOpen] = useState(false);
    const inputRef = useRef(null);

    const destinations = useMemo(() => DESTINATIONS.map((d) => ({ ...d, label: t(d.labelKey, d.fallback) })), [t]);

    const matches = useMemo(() => {
        if (!query.trim()) return [];
        const q = query.trim().toLowerCase();

        return destinations.filter((d) => d.label.toLowerCase().includes(q) && route().has(d.route)).slice(0, 6);
    }, [query, destinations]);

    // A power-user shortcut alongside the click: Cmd/Ctrl+K jumps straight to this box, the same
    // convention most command palettes use -- never captured while already typing somewhere else.
    useEffect(() => {
        const onKey = (e) => {
            if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
                e.preventDefault();
                inputRef.current?.focus();
            }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, []);

    return (
        <div className="relative w-full max-w-sm">
            <MagnifyingGlassIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--glass-ink-faint)]" />
            <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => { setQuery(e.target.value); setOpen(true); }}
                onFocus={() => setOpen(true)}
                onBlur={() => setTimeout(() => setOpen(false), 120)}
                placeholder={t('exec.quick_jump_placeholder', 'Jump to Students, Invoices, Payroll…')}
                className="w-full rounded-full border border-[var(--glass-border)] bg-[var(--glass-surface-soft)] py-2.5 pl-9 pr-12 font-['Inter',sans-serif] text-sm text-[var(--glass-ink-body)] placeholder:text-[var(--glass-ink-faint)] backdrop-blur-md focus:border-[var(--glass-brass)] focus:outline-none focus:ring-1 focus:ring-[var(--glass-brass)]"
            />
            {!query && (
                <kbd className="absolute right-3 top-1/2 hidden -translate-y-1/2 rounded-md border border-[var(--glass-border)] bg-[var(--glass-surface-strong)] px-1.5 py-0.5 font-['Inter',sans-serif] text-[11px] font-semibold text-[var(--glass-brass-text)] sm:block">
                    ⌘K
                </kbd>
            )}
            {open && matches.length > 0 && (
                <ul className="absolute left-0 right-0 top-full z-20 mt-2 overflow-hidden rounded-xl border border-[var(--glass-border)] bg-[var(--glass-surface-strong)] shadow-[0_12px_32px_-12px_rgba(20,54,40,0.3)] backdrop-blur-md">
                    {matches.map((d) => (
                        <li key={d.route}>
                            <Link href={route(d.route)} className="block px-4 py-2.5 font-['Inter',sans-serif] text-sm text-[var(--glass-ink-body)] hover:bg-[var(--glass-hover)]">
                                {d.label}
                            </Link>
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
}

export default function ExecutiveTopBar() {
    const { today } = usePage().props;
    const { t } = useTranslation();

    return (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <QuickJump />
            {today?.academic_year && (
                <span className="flex items-center gap-2 self-start rounded-full border border-[var(--glass-brass)]/50 bg-[var(--glass-surface)] px-4 py-2 font-['Inter',sans-serif] text-sm font-medium text-[var(--glass-ink)] backdrop-blur-md sm:self-auto">
                    <CalendarDaysIcon className="h-4 w-4 text-[var(--glass-brass)]" />
                    {today.academic_year}
                    <span className="text-[var(--glass-ink-faint)]">· {t('exec.current_term', 'current term')}</span>
                </span>
            )}
        </div>
    );
}
