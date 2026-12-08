import { Link } from '@inertiajs/react';

// One permission-gated module card on the dashboard (Library, Discipline, Accounting, Security, HR,
// Inventory, Procurement...) -- same warm-glass language as KpiCard, just sized for a module's own
// mini-breakdown instead of a single headline number. Dashboard.jsx only ever renders this when the
// signed-in account's own permissions unlocked that module's data in the first place (see
// DashboardController, where every one of these returns null for anyone without it).
export default function ModuleWidget({ title, icon: Icon, href, hrefLabel, children }) {
    return (
        <div className="flex flex-col rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-surface)] p-5 shadow-[0_1px_2px_rgba(20,54,40,0.06)] backdrop-blur-md">
            <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                    {Icon && (
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--glass-ink-tint)] text-[var(--glass-ink)]">
                            <Icon className="h-4.5 w-4.5" />
                        </span>
                    )}
                    <h3 className="font-display text-[15px] font-semibold text-[var(--glass-ink)]">{title}</h3>
                </div>
                {href && (
                    <Link href={href} className="-my-2 -mr-2 inline-flex min-h-[44px] shrink-0 items-center rounded-lg px-2 text-sm font-semibold text-[var(--glass-brass-text)] hover:bg-[var(--glass-hover)] hover:underline">
                        {hrefLabel} →
                    </Link>
                )}
            </div>
            <div className="mt-4">{children}</div>
        </div>
    );
}
