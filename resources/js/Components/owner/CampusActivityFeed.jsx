import useAuditWords from '@/hooks/useAuditWords';

function monogram(name) {
    const parts = (name || '').trim().split(/\s+/).filter(Boolean);
    return ((parts[0]?.[0] ?? '') + (parts[1]?.[0] ?? '')).toUpperCase();
}

/** Consecutive entries by the same actor doing the same action (e.g. five quick "updated a user" rows
 *  in a row) collapse into one, so a bulk edit reads as one event instead of flooding the feed -- the
 *  newest entry's own subject/timestamp leads, and the rest are named only by their count, never hidden
 *  (the full, ungrouped trail is always one click away on the real Audit Log page). */
function grouped(activity) {
    const out = [];
    for (const entry of activity) {
        const last = out[out.length - 1];
        if (last && last.actor === entry.actor && last.action === entry.action) {
            last.extraCount += 1;
        } else {
            out.push({ ...entry, extraCount: 0 });
        }
    }
    return out;
}

// A read-only glance at the audit trail -- the owner's own full AuditLog screen shows everything and
// every filter; this is just its newest handful, so the dashboard reads as "alive" without becoming a
// second audit-log page. Action codes (e.g. "invoice.updated") are turned into words via the exact
// same useAuditWords() hook AuditLog/Index.jsx uses -- actor, action and subject are kept as three
// separate pieces (never grammatically merged into one hand-built English sentence) because the
// translated action phrase ("Changed: invoice") is a complete sentence of its own in every language,
// not a verb fragment safe to splice an actor's name in front of.
export default function CampusActivityFeed({ activity }) {
    const { t, action } = useAuditWords();
    const rows = grouped(activity);

    return (
        <div className="rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-surface)] p-5 shadow-[0_1px_2px_rgba(20,54,40,0.06)] backdrop-blur-md">
            <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                    <span className="relative flex h-2 w-2">
                        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#2F6F52] opacity-60" />
                        <span className="relative inline-flex h-2 w-2 rounded-full bg-[#2F6F52]" />
                    </span>
                    <h3 className="font-['Playfair_Display',serif] text-lg font-semibold text-[var(--glass-ink)]">{t('exec.activity_title', 'Live Campus Activity')}</h3>
                </div>
                <span className="rounded-full bg-[var(--glass-ink-tint)] px-3 py-1 font-['Inter',sans-serif] text-xs font-medium text-[var(--glass-ink-muted)]">
                    {t('exec.activity_filter_all', 'All Events')}
                </span>
            </div>

            {rows.length === 0 ? (
                <p className="mt-4 font-['Inter',sans-serif] text-sm text-[var(--glass-ink-muted)]">{t('exec.activity_empty', 'Nothing recorded yet today.')}</p>
            ) : (
                <ol className="mt-3 space-y-3">
                    {rows.map((entry) => (
                        <li key={entry.id} className="flex gap-3 text-sm">
                            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--glass-ink-tint)] font-['Inter',sans-serif] text-[11px] font-bold text-[var(--glass-ink)]">
                                {monogram(entry.actor)}
                            </span>
                            <span className="min-w-0 flex-1 font-['Inter',sans-serif] text-[var(--glass-ink-body)]">
                                <span className="font-semibold">{entry.actor}</span>
                                {entry.actor_role && (
                                    <span className="ml-1.5 rounded-full bg-[var(--glass-brass-tint)] px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[var(--glass-brass-text)]">
                                        {t(`staff.role_${entry.actor_role}`, entry.actor_role)}
                                    </span>
                                )}
                                <span> — {action(entry.action)}</span>
                                {entry.subject_label && <span className="text-[var(--glass-ink-muted)]"> · {entry.subject_label}</span>}
                                {entry.extraCount > 0 && (
                                    <span className="ml-1.5 text-[var(--glass-ink-faint)]">{t('exec.activity_grouped_count', '+{{count}} more', { count: entry.extraCount })}</span>
                                )}
                                <span className="mt-0.5 block text-xs text-[var(--glass-ink-faint)]">{entry.created_at}</span>
                            </span>
                        </li>
                    ))}
                </ol>
            )}
        </div>
    );
}
