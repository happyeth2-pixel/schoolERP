import TeacherHome from '@/Components/TeacherHome';
import ParentHome from '@/Components/ParentHome';
import TodayHeader from '@/Components/TodayHeader';
import HomeTasks from '@/Components/HomeTasks';
import { personaFor } from '@/homeTasks';
import ApprovalsOverdueList from '@/Components/owner/ApprovalsOverdueList';
import CampusActivityFeed from '@/Components/owner/CampusActivityFeed';
import ExecutiveRail from '@/Components/owner/ExecutiveRail';
import ExecutiveTopBar from '@/Components/owner/ExecutiveTopBar';
import KpiCard from '@/Components/owner/KpiCard';
import { ProgressBar, RingGauge, Sparkline } from '@/Components/owner/KpiVisuals';
import RevenueExpenseChart from '@/Components/owner/RevenueExpenseChart';
import PercentTrend from '@/Components/charts/PercentTrend';
import { dayLong, dayShort } from '@/Components/charts/chartLabels';
import {
    AccountingWidget,
    AuditCategoryWidget,
    DemographicsWidget,
    DisciplineWidget,
    HrWidget,
    InventoryWidget,
    LibraryWidget,
    MedicalWidget,
    ProcurementWidget,
    SecurityWidget,
} from '@/Components/owner/ModuleWidgets';
import Dropdown from '@/Components/Dropdown';
import { FlashMessages } from '@/Components/ui';
import AuthenticatedLayout from '@/Layouts/AuthenticatedLayout';
import {
    BanknotesIcon,
    BuildingLibraryIcon,
    ChevronDownIcon,
    CurrencyDollarIcon,
    DocumentPlusIcon,
    MegaphoneIcon,
    PlusIcon,
    UserGroupIcon,
    UserPlusIcon,
} from '@heroicons/react/24/outline';
import { Deferred, Head, Link, router, usePage } from '@inertiajs/react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

/**
 * The executive dashboard -- a deliberately different, bespoke "warm frosted glass" look (Playfair
 * Display titles, Inter tabular-nums data, forest-green/brass accents over a warm sand-to-sage
 * backdrop). Shared by every office-tier account (owner, branch_admin, accountant, auditor, and any
 * future custom staff title) -- see this file's own default export for why teacher/parent keep a
 * separate page instead. PERMISSION-DRIVEN, not role-driven: every KPI card, the finance chart, and
 * every module widget below only renders when DashboardController sent real data for it, which it only
 * does when this specific account's own permissions unlock that module (see that controller's
 * orgStats()/executiveStats() and each module's own *Stats() method) -- two accounts with the same role
 * title can and do see a different dashboard here if their permissions differ. Still rendered inside
 * AuthenticatedLayout, so the real sidebar/notifications/language switcher/logout are untouched; see
 * Components/owner/ExecutiveRail.jsx for why this page's own "collapsible rail" is a second, page-local
 * thing rather than a restyle of that real one.
 */
function OwnerExecutiveDashboard({ stats }) {
    const { auth, today } = usePage().props;
    const { t, i18n } = useTranslation();
    const calendarPref = auth.school?.calendar_preference ?? 'both';
    const exec = stats.executive ?? {};
    const capacity = exec.enrollment_capacity;
    const has = (p) => (auth.permissions ?? []).includes(p);
    // Mirrors DashboardController's own gates one-to-one -- see canSeeMoney()/canPeople/canAudit there.
    const canFinance = has('view-financial-reports') || has('manage-invoices') || has('manage-fee-structures');
    const canPeople = has('manage-students') || has('manage-classes') || auth.role === 'auditor';
    const canQuickAct = has('manage-students') || has('manage-staff') || has('manage-invoices') || has('payroll-manage');
    // A trend for the Net Cashflow tile: each month's net (revenue - expenses) from the same 6-month
    // series the chart below already plots -- not a second figure, just a faster-to-scan view of it.
    const cashflowTrend = (exec.revenue_expense_series ?? []).map((p) => p.revenue - p.expenses);
    const [notifying, setNotifying] = useState(false);

    const notifyTeachers = () => {
        setNotifying(true);
        router.post(route('dashboard.notify-attendance'), {}, {
            preserveScroll: true,
            onFinish: () => setNotifying(false),
        });
    };

    return (
        <section aria-labelledby="exec-title" className="relative" data-testid="exec-overview">
            <div className="relative">
                <div className="mb-6 flex flex-col gap-4 border-t border-[var(--glass-border)] pt-8 sm:flex-row sm:items-start sm:justify-between">
                    <div>
                        <h2 id="exec-title" className="font-display text-2xl font-bold text-[var(--glass-ink)] sm:text-3xl">
                            {t('exec.how_school_is_doing', 'How the school is doing')}
                        </h2>
                        {today && (
                            <p className="mt-1 text-sm font-medium text-[var(--glass-brass-text)]">{today.formatted}</p>
                        )}
                    </div>

                    {canQuickAct && (
                        <Dropdown>
                            <Dropdown.Trigger>
                                <button type="button" className="flex min-h-[48px] items-center gap-2 rounded-xl bg-[var(--glass-active-bg)] px-4 py-2.5 text-base font-semibold text-white hover:bg-[var(--glass-active-hover)]">
                                    <PlusIcon className="h-5 w-5" /> {t('exec.quick_action', 'Quick Action')} <ChevronDownIcon className="h-4 w-4" />
                                </button>
                            </Dropdown.Trigger>
                            <Dropdown.Content align="right" width="56" contentClasses="py-1 bg-[var(--glass-surface-strong)] backdrop-blur-md border border-[var(--glass-border)]">
                                {has('manage-students') && (
                                    <Link href={route('students.create')} className="flex min-h-[48px] items-center gap-2.5 px-4 py-2.5 text-base text-[var(--glass-ink-body)] hover:bg-[var(--glass-hover)]">
                                        <UserPlusIcon className="h-5 w-5 text-[var(--glass-brass)]" /> {t('exec.quick_action_student', 'Register Student')}
                                    </Link>
                                )}
                                {has('manage-staff') && (
                                    <Link href={route('staff.create')} className="flex min-h-[48px] items-center gap-2.5 px-4 py-2.5 text-base text-[var(--glass-ink-body)] hover:bg-[var(--glass-hover)]">
                                        <UserGroupIcon className="h-5 w-5 text-[var(--glass-brass)]" /> {t('exec.quick_action_staff', 'Add Staff Member')}
                                    </Link>
                                )}
                                {has('manage-invoices') && (
                                    <Link href={route('invoices.wizard')} className="flex min-h-[48px] items-center gap-2.5 px-4 py-2.5 text-base text-[var(--glass-ink-body)] hover:bg-[var(--glass-hover)]">
                                        <DocumentPlusIcon className="h-5 w-5 text-[var(--glass-brass)]" /> {t('exec.quick_action_invoice', 'New Invoice')}
                                    </Link>
                                )}
                                {has('payroll-manage') && (
                                    <Link href={route('payroll-runs.index')} className="flex min-h-[48px] items-center gap-2.5 px-4 py-2.5 text-base text-[var(--glass-ink-body)] hover:bg-[var(--glass-hover)]">
                                        <BanknotesIcon className="h-5 w-5 text-[var(--glass-brass)]" /> {t('exec.quick_action_payroll', 'Run Payroll')}
                                    </Link>
                                )}
                            </Dropdown.Content>
                        </Dropdown>
                    )}
                </div>

                <div className="mb-6"><ExecutiveTopBar /></div>

                <div className="flex gap-6">
                    <ExecutiveRail />

                    <div className="min-w-0 flex-1 space-y-6">
                        {(canFinance || canPeople || exec.attendance_pending_homerooms != null) && (
                            <section id="exec-overview" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                                {canFinance && (
                                    <KpiCard
                                        icon={CurrencyDollarIcon}
                                        label={t('dashboard.fee_collection_rate', 'Fee Collection Rate')}
                                        value={stats.fee_collection_rate != null ? `${stats.fee_collection_rate}%` : '—'}
                                        caption={stats.fees_total != null
                                            ? t('exec.kpi_fee_caption', '{{paid}} of {{total}} ETB billed', { paid: Number(stats.fees_paid ?? 0).toLocaleString(), total: Number(stats.fees_total).toLocaleString() })
                                            : t('exec.kpi_no_invoices', 'No invoices yet')}
                                    >
                                        {stats.fee_collection_rate != null && <ProgressBar pct={stats.fee_collection_rate} />}
                                    </KpiCard>
                                )}
                                {canFinance && (
                                    <KpiCard
                                        icon={BanknotesIcon}
                                        label={t('exec.kpi_net_cashflow', 'Net cashflow (30d)')}
                                        value={`${Number(exec.net_cashflow_30d ?? 0).toLocaleString()} ETB`}
                                        caption={t('exec.kpi_net_cashflow_caption', 'Collected, net of refunds')}
                                        tone="brass"
                                    >
                                        <Sparkline values={cashflowTrend} />
                                        <div className="mt-3 space-y-1 text-[12px] text-[var(--glass-ink-muted)]">
                                            <p>{t('dashboard.fees_collected_today')}: <span className="font-semibold text-[var(--glass-ink)]">{Number(exec.collected_today ?? 0).toLocaleString()}</span></p>
                                            <p>{t('dashboard.fees_collected_month')}: <span className="font-semibold text-[var(--glass-ink)]">{Number(exec.collected_this_month ?? 0).toLocaleString()}</span></p>
                                        </div>
                                    </KpiCard>
                                )}
                                {exec.attendance_pending_homerooms != null && (
                                    <KpiCard
                                        icon={UserGroupIcon}
                                        label={t('dashboard.today_attendance', "Today's Attendance")}
                                        value={stats.today_attendance_rate != null ? `${stats.today_attendance_rate}%` : t('exec.pending_roll_call', 'Pending roll call')}
                                        caption={stats.today_attendance_rate != null
                                            ? (exec.attendance_pending_homerooms > 0
                                                ? t('exec.kpi_attendance_pending', { count: exec.attendance_pending_homerooms })
                                                : t('exec.kpi_attendance_marked', 'Today, marked so far'))
                                            : undefined}
                                    >
                                        {(stats.today_attendance_rate == null || exec.attendance_pending_homerooms > 0) && (
                                            <button
                                                type="button"
                                                onClick={notifyTeachers}
                                                disabled={notifying}
                                                className="mt-3 inline-flex items-center gap-1 text-[13px] font-semibold text-[var(--glass-brass-text)] hover:underline disabled:opacity-60"
                                            >
                                                <MegaphoneIcon className="h-4 w-4" /> {t('exec.notify_teachers', 'Notify Teachers')} →
                                            </button>
                                        )}
                                    </KpiCard>
                                )}
                                {canPeople && (
                                    <KpiCard
                                        icon={capacity ? undefined : BuildingLibraryIcon}
                                        label={t('exec.kpi_enrollment_capacity', 'Enrollment capacity')}
                                        value={capacity ? `${capacity.pct}%` : '—'}
                                        caption={capacity
                                            ? t('exec.kpi_capacity_caption', '{{enrolled}} of {{capacity}} seats', { enrolled: capacity.enrolled, capacity: capacity.capacity })
                                            : t('exec.kpi_capacity_none', 'No section capacities set')}
                                        tone="brass"
                                    >
                                        {capacity && (
                                            <div className="absolute right-5 top-5">
                                                <RingGauge pct={capacity.pct} />
                                            </div>
                                        )}
                                    </KpiCard>
                                )}
                            </section>
                        )}

                        {canFinance && (
                            <section id="exec-finance" className="rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-surface)] p-5 shadow-[0_1px_2px_rgba(20,54,40,0.06)] backdrop-blur-md">
                                <h2 className="font-display text-lg font-semibold text-[var(--glass-ink)]">{t('exec.chart_title', 'Tuition revenue vs. operating expenses')}</h2>
                                <p className="mb-4 text-sm text-[var(--glass-ink-muted)]">{t('exec.chart_subtitle', 'Last 6 months, cash actually collected and paid out')}</p>
                                <RevenueExpenseChart series={exec.revenue_expense_series ?? []} />
                            </section>
                        )}

                        {exec.attendance_trend?.length >= 2 && (
                            <section id="exec-attendance" className="rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-surface)] p-5 shadow-[0_1px_2px_rgba(20,54,40,0.06)] backdrop-blur-md" data-testid="exec-attendance-trend">
                                <h2 className="font-display text-lg font-semibold text-[var(--glass-ink)]">{t('charts.att_two_weeks')}</h2>
                                <p className="mb-4 text-sm text-[var(--glass-ink-muted)]">{t('charts.school_att_desc')}</p>
                                <PercentTrend
                                    testId="school-trend"
                                    ariaLabel={t('charts.att_two_weeks')}
                                    points={exec.attendance_trend.map((d) => ({ key: d.date, short: dayShort(d.date, calendarPref), label: dayLong(d.date, calendarPref, i18n.language), value: d.rate, note: t('charts.marks_count', { count: d.marked }) }))}
                                />
                            </section>
                        )}

                        {(exec.actions?.length > 0 || exec.overdue_invoices?.length > 0 || exec.activity) && (
                            <div className="grid gap-6 lg:grid-cols-2">
                                {(exec.actions?.length > 0 || exec.overdue_invoices?.length > 0) && (
                                    <section id="exec-approvals">
                                        <ApprovalsOverdueList actions={exec.actions ?? []} overdueInvoices={exec.overdue_invoices ?? []} />
                                    </section>
                                )}
                                {exec.activity && (
                                    <section id="exec-activity">
                                        <CampusActivityFeed activity={exec.activity} />
                                    </section>
                                )}
                            </div>
                        )}

                        {/* Module widgets: each one is DashboardController's own permission gate made visible --
                            every stats key here is null unless this specific account's permissions unlocked it
                            (see that controller's library/discipline/accounting/security/hr/inventory/procurement/
                            medical *Stats() methods), so this grid is never the same for two accounts with
                            different authority, whatever their role title says. */}
                        {(stats.library || stats.discipline || stats.accounting || stats.security || stats.hr || stats.inventory || stats.procurement || stats.medical || exec.audit_category_breakdown?.length > 0) && (
                            <section id="exec-modules" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                                {stats.library && <LibraryWidget data={stats.library} />}
                                {stats.discipline && <DisciplineWidget data={stats.discipline} />}
                                {stats.accounting && <AccountingWidget data={stats.accounting} />}
                                {stats.security && <SecurityWidget data={stats.security} />}
                                {stats.hr && <HrWidget data={stats.hr} />}
                                {stats.inventory && <InventoryWidget data={stats.inventory} requisitions={stats.requisitions} assets={stats.assets} />}
                                {stats.procurement && <ProcurementWidget data={stats.procurement} />}
                                {stats.medical && <MedicalWidget data={stats.medical} />}
                                {exec.audit_category_breakdown?.length > 0 && <AuditCategoryWidget items={exec.audit_category_breakdown} />}
                            </section>
                        )}

                        {stats.demographics && (
                            <section id="exec-demographics" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                                <DemographicsWidget data={stats.demographics} />
                            </section>
                        )}
                    </div>
                </div>
            </div>
        </section>
    );
}

/** Grey shapes in the overview's place while its figures load (a second after the tiles). */
function OverviewSkeleton() {
    const block = 'animate-pulse rounded-2xl bg-white/60 dark:bg-stone-800/60';
    return (
        <div className="space-y-4" aria-busy="true" data-testid="overview-loading">
            <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                {[0, 1, 2, 3].map((i) => <div key={i} className={`${block} h-28`} />)}
            </div>
            <div className="grid gap-4 lg:grid-cols-3">
                <div className={`${block} h-72 lg:col-span-2`} />
                <div className={`${block} h-72`} />
            </div>
        </div>
    );
}

export default function Dashboard({ stats, home }) {
    const { auth } = usePage().props;
    const { t } = useTranslation();

    // A parent's home is its own page: one child at a time, and the five things a parent comes for.
    if (auth.role === 'parent') {
        return (
            <AuthenticatedLayout header={<h2 className="text-lg font-semibold leading-tight text-stone-800 dark:text-stone-200">{t('menu.home')}</h2>}>
                <Head title={t('menu.home')} />
                <div className="py-6 sm:py-8">
                    <div className="mx-auto max-w-2xl px-4 sm:px-6 lg:px-8">
                        <TodayHeader className="mb-4" />
                        <ParentHome stats={stats} />
                    </div>
                </div>
            </AuthenticatedLayout>
        );
    }

    // A teacher's home is its own page too, same reasoning as a parent's: near-universally phone-only,
    // first-time-computer users, for whom a 12-item office-admin sidebar is not something to ask them to
    // learn. Giant buttons for everything, their own classes shown plainly, nothing else.
    if (auth.role === 'teacher') {
        return (
            <AuthenticatedLayout header={<h2 className="text-lg font-semibold leading-tight text-stone-800 dark:text-stone-200">{t('menu.home')}</h2>}>
                <Head title={t('menu.home')} />
                <div className="py-6 sm:py-8">
                    <div className="mx-auto max-w-2xl px-4 sm:px-6 lg:px-8">
                        <TodayHeader className="mb-4" />
                        <TeacherHome stats={stats} />
                    </div>
                </div>
            </AuthenticatedLayout>
        );
    }

    // Every office account (owner, branch admin, accountant, auditor, front desk) first gets the same
    // plain "What do you want to do today?" tiles -- the few jobs this person does most, one tap each,
    // picked from their own permissions (homeTasks.js). Below them, for anyone who runs or checks the
    // school, the executive overview: figures, the money chart, approvals, activity. The front desk only
    // registers, finds and prints, so it gets the tiles alone -- a wall of charts would only get in the way.
    const persona = personaFor(auth.role, (p) => (auth.permissions ?? []).includes(p));
    return (
        <AuthenticatedLayout header={<h2 className="text-lg font-semibold leading-tight text-stone-800 dark:text-stone-200">{t('menu.home')}</h2>}>
            <Head title={t('menu.home')} />
            <div className="relative w-full overflow-x-hidden px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
                <div className="mx-auto max-w-7xl space-y-8">
                    <FlashMessages />
                    <HomeTasks stats={home ?? stats} />
                    {persona !== 'frontdesk' && (
                        <Deferred data="stats" fallback={<OverviewSkeleton />}>
                            <OwnerExecutiveDashboard stats={stats} />
                        </Deferred>
                    )}
                </div>
            </div>
        </AuthenticatedLayout>
    );
}
