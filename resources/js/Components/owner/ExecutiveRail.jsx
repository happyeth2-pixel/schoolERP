import { Link } from '@inertiajs/react';
import {
    BanknotesIcon,
    ChartBarIcon,
    ChevronDoubleLeftIcon,
    ChevronDoubleRightIcon,
    ClipboardDocumentListIcon,
    DocumentTextIcon,
    Squares2X2Icon,
} from '@heroicons/react/24/outline';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

const STORAGE_KEY = 'exec-rail-collapsed';

function readStored() {
    try {
        return localStorage.getItem(STORAGE_KEY) === '1';
    } catch {
        return false;
    }
}

const ITEMS = [
    { key: 'overview', labelKey: 'exec.rail_overview', fallback: 'Overview', icon: Squares2X2Icon, href: '#exec-overview' },
    { key: 'finance', labelKey: 'exec.rail_finance', fallback: 'Finance', icon: ChartBarIcon, href: '#exec-finance' },
    { key: 'approvals', labelKey: 'exec.rail_approvals', fallback: 'Approvals', icon: ClipboardDocumentListIcon, href: '#exec-approvals' },
    { key: 'activity', labelKey: 'exec.rail_activity', fallback: 'Activity', icon: BanknotesIcon, href: '#exec-activity' },
];

/**
 * This dashboard's own slim quick-jump rail -- in-page section anchors plus the handful of module
 * pages an owner opens most from here. This is deliberately NOT the app's real sidebar (see
 * Layouts/AuthenticatedLayout.jsx, which every role's every page keeps, with its full permission-
 * aware navigation, notifications and language switcher): replacing that globally for one page's
 * aesthetic would cost every other screen its actual navigation. This rail sits inside the
 * executive dashboard's own content column, collapsible and remembered per browser like the real
 * sidebar is, but scoped to this one page.
 */
export default function ExecutiveRail() {
    const { t } = useTranslation();
    const [collapsed, setCollapsed] = useState(readStored);

    const toggle = () => {
        const next = !collapsed;
        setCollapsed(next);
        try {
            localStorage.setItem(STORAGE_KEY, next ? '1' : '0');
        } catch {
            // per-viewer convenience only; fine if it can't be remembered
        }
    };

    return (
        <nav
            aria-label="Dashboard sections"
            className={`sticky top-6 hidden shrink-0 self-start rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-surface)] p-3 backdrop-blur-md transition-all lg:flex lg:flex-col lg:gap-1 ${collapsed ? 'w-16' : 'w-48'}`}
        >
            {ITEMS.map((item) => {
                const Icon = item.icon;
                const label = t(item.labelKey, item.fallback);

                return (
                    <a
                        key={item.key}
                        href={item.href}
                        title={collapsed ? label : undefined}
                        className={`flex items-center gap-3 rounded-xl px-3 py-2.5 font-['Inter',sans-serif] text-sm text-[var(--glass-ink-body)] transition-colors hover:bg-[var(--glass-hover)] ${collapsed ? 'justify-center' : ''}`}
                    >
                        <Icon className="h-5 w-5 shrink-0 text-[var(--glass-ink-soft)]" />
                        {!collapsed && <span>{label}</span>}
                    </a>
                );
            })}

            <div className="my-2 border-t border-[var(--glass-divider)]" />

            <Link
                href={route('invoices.index')}
                title={collapsed ? t('exec.rail_invoices', 'Invoices') : undefined}
                className={`flex items-center gap-3 rounded-xl px-3 py-2.5 font-['Inter',sans-serif] text-sm text-[var(--glass-ink-body)] transition-colors hover:bg-[var(--glass-hover)] ${collapsed ? 'justify-center' : ''}`}
            >
                <DocumentTextIcon className="h-5 w-5 shrink-0 text-[var(--glass-ink-soft)]" />
                {!collapsed && <span>{t('exec.rail_invoices', 'Invoices')}</span>}
            </Link>

            <button
                type="button"
                onClick={toggle}
                className="mt-2 flex items-center justify-center gap-2 rounded-xl px-3 py-2 font-['Inter',sans-serif] text-xs font-medium text-[var(--glass-ink-muted)] transition-colors hover:bg-[var(--glass-hover)]"
            >
                {collapsed ? <ChevronDoubleRightIcon className="h-4 w-4" /> : <><ChevronDoubleLeftIcon className="h-4 w-4" /> {t('exec.rail_collapse', 'Collapse')}</>}
            </button>
        </nav>
    );
}
