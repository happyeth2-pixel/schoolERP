import useAuditWords from '@/hooks/useAuditWords';
import MiniDonut from '@/Components/owner/MiniDonut';
import ModuleWidget from '@/Components/owner/ModuleWidget';
import {
    AcademicCapIcon,
    BookOpenIcon,
    BriefcaseIcon,
    CalculatorIcon,
    ChartPieIcon,
    HeartIcon,
    ShieldExclamationIcon,
    ShieldCheckIcon,
    TruckIcon,
} from '@heroicons/react/24/outline';
import { useTranslation } from 'react-i18next';

// Every component below renders only when Dashboard.jsx's caller already confirmed the matching stats
// key is non-null (i.e. DashboardController's own permission gate let the data through) -- see that
// file's own per-module methods (libraryStats, disciplineStats, etc). None of these re-check a
// permission themselves; the data's mere presence IS the permission check already having passed.
// Reuses the plain "label / value" rows and translation keys the dashboard already had (dashboard.*,
// computed server-side but never actually rendered anywhere until now) rather than inventing a second
// set -- see HrWidget/InventoryWidget/ProcurementWidget/MedicalWidget below.

function StatRow({ label, value, tone }) {
    return (
        <div className="flex items-center justify-between font-['Inter',sans-serif] text-[13px]">
            <span className="text-[var(--glass-ink-muted)]">{label}</span>
            <span className="font-semibold tabular-nums" style={{ color: tone ?? 'var(--glass-ink)' }}>{value}</span>
        </div>
    );
}

export function LibraryWidget({ data }) {
    const { t } = useTranslation();
    const good = 'var(--glass-status-good)';
    const critical = 'var(--glass-status-critical)';

    return (
        <ModuleWidget title={t('dashboard.module_library')} icon={BookOpenIcon} href={route('library.index')} hrefLabel={t('dashboard.view_link')}>
            <MiniDonut segments={[
                { label: t('dashboard.library_on_time'), value: data.on_time_loans, color: good },
                { label: t('dashboard.library_overdue'), value: data.overdue_loans, color: critical },
            ]} />
            {data.unresolved_fines > 0 && (
                <p className="mt-3 font-['Inter',sans-serif] text-[13px] text-[var(--glass-ink-muted)]">
                    {t('dashboard.library_fines', { amount: data.unresolved_fines.toLocaleString() })}
                </p>
            )}
        </ModuleWidget>
    );
}

export function DisciplineWidget({ data }) {
    const { t } = useTranslation();
    const good = 'var(--glass-status-good)';
    const neutral = 'var(--glass-status-neutral)';
    const critical = 'var(--glass-status-critical)';

    return (
        <ModuleWidget title={t('nav.discipline_dashboard')} icon={ShieldExclamationIcon} href={route('discipline.index')} hrefLabel={t('dashboard.view_link')}>
            <MiniDonut segments={[
                { label: t('dashboard.discipline_open'), value: data.open, color: critical },
                { label: t('dashboard.discipline_review'), value: data.under_review, color: neutral },
                { label: t('dashboard.discipline_resolved'), value: data.resolved, color: good },
            ]} />
            <p className="mt-3 font-['Inter',sans-serif] text-[12px] text-[var(--glass-ink-faint)]">{t('dashboard.discipline_period')}</p>
        </ModuleWidget>
    );
}

export function AccountingWidget({ data }) {
    const { t } = useTranslation();

    return (
        <ModuleWidget title={t('dashboard.module_accounting')} icon={CalculatorIcon} href={route('accounting.overview')} hrefLabel={t('dashboard.view_link')}>
            <p className="font-['Inter',sans-serif] text-sm text-[var(--glass-ink-body)]">
                {data.current_period ? t('dashboard.accounting_period', { name: data.current_period }) : t('dashboard.accounting_no_period')}
            </p>
            {data.draft_entries > 0 && (
                <p className="mt-1.5 font-['Inter',sans-serif] text-[13px] text-[var(--glass-ink-muted)]">
                    {t('dashboard.accounting_draft_entries', { count: data.draft_entries })}
                </p>
            )}
        </ModuleWidget>
    );
}

export function SecurityWidget({ data }) {
    const { t } = useTranslation();
    const concerning = data.concerning_7d > 0;

    return (
        <ModuleWidget title={t('dashboard.module_security')} icon={ShieldCheckIcon} href={route('security-log.index')} hrefLabel={t('dashboard.view_link')}>
            <p className="font-['Inter',sans-serif] text-sm text-[var(--glass-ink-body)]">{t('dashboard.security_total', { count: data.total_7d })}</p>
            <p className="mt-1.5 font-['Inter',sans-serif] text-[13px] font-semibold" style={{ color: concerning ? 'var(--glass-status-critical)' : 'var(--glass-status-good)' }}>
                {concerning ? t('dashboard.security_concerning', { count: data.concerning_7d }) : t('dashboard.security_clear')}
            </p>
        </ModuleWidget>
    );
}

export function HrWidget({ data }) {
    const { t } = useTranslation();

    return (
        <ModuleWidget title={t('dashboard.module_hr')} icon={BriefcaseIcon} href={route('employees.index')} hrefLabel={t('dashboard.view_link')}>
            <div className="space-y-1.5">
                <StatRow label={t('dashboard.total_employees')} value={data.total_employees} />
                {data.pending_leave_requests > 0 && <StatRow label={t('dashboard.pending_leave_requests')} value={data.pending_leave_requests} />}
                {data.contracts_expiring_soon > 0 && <StatRow label={t('dashboard.contracts_expiring_soon')} value={data.contracts_expiring_soon} tone="var(--glass-status-critical)" />}
                {data.attendance_today && (
                    <StatRow label={t('dashboard.staff_attendance_today')} value={data.attendance_today.rate != null ? `${data.attendance_today.rate}%` : `${data.attendance_today.marked} ${t('dashboard.employees_marked')}`} />
                )}
                {data.reviews_finalized_this_year > 0 && <StatRow label={t('dashboard.reviews_finalized_this_year')} value={data.reviews_finalized_this_year} />}
                {data.latest_payroll_run && <StatRow label={t('dashboard.latest_payroll_run_x', { period: data.latest_payroll_run.label })} value={data.latest_payroll_run.status} />}
            </div>
        </ModuleWidget>
    );
}

export function InventoryWidget({ data, requisitions, assets }) {
    const { t } = useTranslation();
    const good = 'var(--glass-status-good)';
    const neutral = 'var(--glass-status-neutral)';
    const critical = 'var(--glass-status-critical)';
    const healthy = Math.max(0, data.total_items - data.low_stock - data.out_of_stock);

    return (
        <ModuleWidget title={t('dashboard.module_inventory')} icon={AcademicCapIcon} href={route('inventory-items.index')} hrefLabel={t('dashboard.view_link')}>
            <MiniDonut segments={[
                { label: t('dashboard.inventory_ok_stock'), value: healthy, color: good },
                { label: t('dashboard.inventory_low_stock'), value: data.low_stock, color: neutral },
                { label: t('dashboard.inventory_out_of_stock'), value: data.out_of_stock, color: critical },
            ]} />
            <div className="mt-3 space-y-1.5">
                {assets && <StatRow label={t('dashboard.total_assets')} value={assets.total} />}
                {assets?.under_repair > 0 && <StatRow label={t('dashboard.assets_under_repair')} value={assets.under_repair} tone="var(--glass-status-critical)" />}
                {requisitions?.pending_approvals > 0 && <StatRow label={t('dashboard.pending_approvals')} value={requisitions.pending_approvals} />}
                {requisitions?.my_pending > 0 && <StatRow label={t('dashboard.my_pending_requisitions')} value={requisitions.my_pending} />}
            </div>
        </ModuleWidget>
    );
}

export function ProcurementWidget({ data }) {
    const { t } = useTranslation();
    const nothingPending = (data.pending_approvals ?? 0) === 0 && data.my_pending === 0;

    return (
        <ModuleWidget title={t('dashboard.module_procurement')} icon={TruckIcon} href={route('purchase-requests.index')} hrefLabel={t('dashboard.view_link')}>
            {nothingPending ? (
                <p className="font-['Inter',sans-serif] text-sm text-[var(--glass-ink-muted)]">{t('dashboard.procurement_none')}</p>
            ) : (
                <div className="space-y-1.5">
                    {data.pending_approvals > 0 && <StatRow label={t('dashboard.procurement_pending_approvals')} value={data.pending_approvals} />}
                    {data.my_pending > 0 && <StatRow label={t('dashboard.my_pending_purchase_requests')} value={data.my_pending} />}
                </div>
            )}
        </ModuleWidget>
    );
}

export function MedicalWidget({ data }) {
    const { t } = useTranslation();

    return (
        <ModuleWidget title={t('dashboard.medical_on_file')} icon={HeartIcon} href={route('medical-records.index')} hrefLabel={t('dashboard.view_link')}>
            <p className="font-['Inter',sans-serif] text-2xl font-bold tabular-nums text-[var(--glass-ink)]">
                {t('dashboard.medical_on_file_value', { onFile: data.on_file, total: data.total_enrolled })}
            </p>
        </ModuleWidget>
    );
}

export function DemographicsWidget({ data }) {
    const { t } = useTranslation();
    const male = data.by_gender?.male ?? 0;
    const female = data.by_gender?.female ?? 0;
    const total = male + female || 1;

    return (
        <ModuleWidget title={t('dashboard.student_statistics')} icon={AcademicCapIcon} href={route('students.index')} hrefLabel={t('dashboard.view_link')}>
            <StatRow label={t('dashboard.total_students')} value={data.total} />
            <p className="mt-3 font-['Inter',sans-serif] text-[12px] font-semibold uppercase tracking-wide text-[var(--glass-ink-faint)]">{t('dashboard.students_by_gender')}</p>
            <div className="mt-2 flex h-2 w-full overflow-hidden rounded-full bg-[var(--glass-ink-tint)]">
                <div className="h-full bg-[var(--glass-ink)]" style={{ width: `${(male / total) * 100}%` }} />
                <div className="h-full bg-[var(--glass-brass)]" style={{ width: `${(female / total) * 100}%` }} />
            </div>
            <div className="mt-2 flex gap-4 font-['Inter',sans-serif] text-[13px] text-[var(--glass-ink-muted)]">
                <span><span className="font-semibold text-[var(--glass-ink)]">{male}</span> {t('dashboard.gender_male')}</span>
                <span><span className="font-semibold text-[var(--glass-ink)]">{female}</span> {t('dashboard.gender_female')}</span>
            </div>
        </ModuleWidget>
    );
}

/** A 30-day audit-activity breakdown by category -- deliberately ONE hue at varying bar length
 *  (sequential encoding), never a multi-color pie: an auditor's own activity trail can span a dozen+
 *  categories (student, payment, invoice, staff...), far more than any small validated categorical set
 *  can tell apart, so length does the work color safely can't here. */
export function AuditCategoryWidget({ items }) {
    const { t, noun } = useAuditWords();
    const top = [...items].sort((a, b) => b.count - a.count).slice(0, 6);
    const max = Math.max(...top.map((i) => i.count), 1);

    if (top.length === 0) {
        return null;
    }

    return (
        <ModuleWidget title={t('dashboard.module_activity_breakdown')} icon={ChartPieIcon}>
            <ul className="space-y-2">
                {top.map((item, i) => (
                    <li key={i}>
                        <div className="flex items-center justify-between font-['Inter',sans-serif] text-[13px] text-[var(--glass-ink-body)]">
                            <span className="capitalize">{noun(item.category)}</span>
                            <span className="font-semibold tabular-nums text-[var(--glass-ink)]">{item.count}</span>
                        </div>
                        <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-[var(--glass-ink-tint)]">
                            <div className="h-full rounded-full bg-[var(--glass-chart-revenue)]" style={{ width: `${(item.count / max) * 100}%` }} />
                        </div>
                    </li>
                ))}
            </ul>
        </ModuleWidget>
    );
}
