import { Link } from '@inertiajs/react';
import { ChevronRightIcon, ClockIcon } from '@heroicons/react/24/outline';
import { useTranslation } from 'react-i18next';

// Which existing, already-fully-translated dashboard label each action key shows -- reusing the exact
// strings OrgDashboard's own folded HR/Inventory/Procurement tiles already use (dashboard.* keys),
// rather than inventing a second English-only copy of the same four labels.
const ACTION_LABEL_KEY = {
    payment_proofs: 'dashboard.payment_proofs_pending',
    leave_requests: 'dashboard.pending_leave_requests',
    requisitions: 'dashboard.pending_approvals',
    purchase_requests: 'dashboard.procurement_pending_approvals',
};

function Row({ href, left, right, tone = 'neutral' }) {
    const dot = tone === 'warning' ? 'bg-[var(--glass-brass-text)]' : tone === 'done' ? 'bg-[#2F6F52]' : 'bg-[var(--glass-ink-faint)]';

    return (
        <Link
            href={href}
            className="group flex items-center justify-between gap-3 rounded-xl px-3 py-3 transition-colors hover:bg-[var(--glass-surface-soft)]"
        >
            <span className="flex items-center gap-3">
                <span className={`h-2 w-2 shrink-0 rounded-full ${dot}`} aria-hidden="true" />
                <span className="font-['Inter',sans-serif] text-sm text-[var(--glass-ink-body)]">{left}</span>
            </span>
            <span className="flex items-center gap-2">
                <span className="font-['Inter',sans-serif] text-sm font-semibold tabular-nums text-[var(--glass-ink)]">{right}</span>
                <ChevronRightIcon className="h-4 w-4 text-[var(--glass-ink-faint)] transition-transform group-hover:translate-x-0.5" />
            </span>
        </Link>
    );
}

/**
 * The owner's one consolidated "what's waiting on me" list: every permission-gated approval queue
 * that has something pending, plus the handful of most-overdue fee invoices -- the same counts the
 * generic OrgDashboard already shows three clicks deep in its folded HR/Inventory/Procurement
 * sections, surfaced together here since this is the owner's front page, not a module's. Payment
 * proofs get their own banner above the list (not just another row) -- verifying a proof is the one
 * action here that is purely the owner/accountant's to do (every other row is "someone else is
 * waiting on a different approver", this one genuinely is a single click away for whoever's looking).
 */
export default function ApprovalsOverdueList({ actions, overdueInvoices }) {
    const { t } = useTranslation();
    const paymentProofs = actions.find((a) => a.key === 'payment_proofs' && a.count > 0);
    const pendingActions = actions.filter((a) => a.key !== 'payment_proofs' && a.count > 0);
    const hasAnything = Boolean(paymentProofs) || pendingActions.length > 0 || overdueInvoices.length > 0;

    return (
        <div className="rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-surface)] p-5 shadow-[0_1px_2px_rgba(20,54,40,0.06)] backdrop-blur-md">
            <h3 className="font-['Playfair_Display',serif] text-lg font-semibold text-[var(--glass-ink)]">{t('exec.approvals_title', 'Needs Your Attention')}</h3>

            {!hasAnything && (
                <p className="mt-4 font-['Inter',sans-serif] text-sm text-[var(--glass-ink-muted)]">{t('exec.approvals_empty', 'Nothing is waiting on you right now.')}</p>
            )}

            {paymentProofs && (
                <Link
                    href={paymentProofs.href}
                    className="mt-3 flex items-center justify-between gap-3 rounded-xl border border-[var(--glass-brass)]/40 bg-[var(--glass-brass-tint)] px-4 py-3 transition-colors hover:bg-[var(--glass-brass-tint)]/80"
                >
                    <span className="font-['Inter',sans-serif] text-sm font-semibold text-[var(--glass-brass-text)]">
                        {t('exec.payment_proof_banner', '{{count}} Payment Proof Awaiting Verification', { count: paymentProofs.count })}
                    </span>
                    <span className="shrink-0 font-['Inter',sans-serif] text-sm font-bold text-[var(--glass-active-bg)]">
                        {t('exec.review_proof_action', 'Review Proof')} →
                    </span>
                </Link>
            )}

            {pendingActions.length > 0 && (
                <div className="mt-3 space-y-1">
                    {pendingActions.map((a) => (
                        <Row key={a.key} href={a.href} left={t(ACTION_LABEL_KEY[a.key] ?? a.key)} right={a.count} tone="warning" />
                    ))}
                </div>
            )}

            {overdueInvoices.length > 0 && (
                <div className="mt-4 border-t border-[var(--glass-divider)] pt-3">
                    <p className="mb-1 flex items-center gap-1.5 font-['Inter',sans-serif] text-xs font-medium uppercase tracking-wide text-[var(--glass-ink-faint)]">
                        <ClockIcon className="h-3.5 w-3.5" /> {t('exec.overdue_heading', 'Most Overdue Tuition')}
                    </p>
                    <div className="space-y-1">
                        {overdueInvoices.map((inv) => (
                            <Row
                                key={inv.id}
                                href={inv.href}
                                left={t('exec.overdue_row', '{{name}} · {{days}}d overdue', { name: inv.student_name, days: inv.days_overdue })}
                                right={`${inv.outstanding.toLocaleString()} ETB`}
                                tone="warning"
                            />
                        ))}
                    </div>
                </div>
            )}
        </div>
    );
}
