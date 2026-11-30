import TeacherHome from '@/Components/TeacherHome';
import ParentHome from '@/Components/ParentHome';
import TodayHeader from '@/Components/TodayHeader';
import ApprovalsOverdueList from '@/Components/owner/ApprovalsOverdueList';
import CampusActivityFeed from '@/Components/owner/CampusActivityFeed';
import ExecutiveRail from '@/Components/owner/ExecutiveRail';
import ExecutiveTopBar from '@/Components/owner/ExecutiveTopBar';
import KpiCard from '@/Components/owner/KpiCard';
import { ProgressBar, RingGauge, Sparkline } from '@/Components/owner/KpiVisuals';
import RevenueExpenseChart from '@/Components/owner/RevenueExpenseChart';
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
import { Head, Link, router, usePage } from '@inertiajs/react';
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
    const { t } = useTranslation();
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
        <div className="relative min-h-screen w-full overflow-x-hidden bg-gradient-to-br from-[var(--glass-sand-from)] to-[var(--glass-sand-to)] p-4 sm:p-6 lg:p-8">
            {/* A soft warm-sand/sage/brass mesh -- blurred, low-opacity blobs, the same technique the rest
                of this dashboard already uses for its own ambient backdrop (see .dash-ambient in app.css),
                just this page's own warmer palette instead of brand gold/emerald/sky. */}
            <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
                <span className="absolute -left-20 -top-24 h-96 w-96 rounded-full bg-[var(--glass-brass-tint)] blur-3xl" />
                <span className="absolute right-0 top-1/3 h-[28rem] w-[28rem] rounded-full bg-[var(--glass-ink-tint)] blur-3xl" />
                <span className="absolute bottom-0 left-1/3 h-80 w-80 rounded-full bg-[var(--glass-sage-tint)] blur-3xl" />
            </div>

            <div className="relative mx-auto max-w-7xl">
                <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                    <div>
                        <h1 className="font-['Playfair_Display',serif] text-3xl font-bold text-[var(--glass-ink)] sm:text-4xl">
                            {t('dashboard.welcome', 'Welcome, {{name}}', { name: auth.user.name.split(' ')[0] })}
                        </h1>
                        <p className="mt-1 font-['Inter',sans-serif] text-sm font-medium text-[var(--glass-brass-text)]">
                            {today ? t('exec.header_subtitle', 'Executive Overview · {{date}}', { date: today.formatted }) : t('exec.overview_eyebrow', 'Executive overview')}
                        </p>
                    </div>

                    {canQuickAct && (
                        <Dropdown>
                            <Dropdown.Trigger>
                                <button type="button" className="flex items-center gap-2 rounded-xl bg-[var(--glass-active-bg)] px-4 py-2.5 font-['Inter',sans-serif] text-sm font-semibold text-white hover:bg-[var(--glass-active-hover)]">
                                    <PlusIcon className="h-4 w-4" /> {t('exec.quick_action', 'Quick Action')} <ChevronDownIcon className="h-4 w-4" />
                                </button>
                            </Dropdown.Trigger>
                            <Dropdown.Content align="right" width="56" contentClasses="py-1 bg-[var(--glass-surface-strong)] backdrop-blur-md border border-[var(--glass-border)]">
                                {has('manage-students') && (
                                    <Link href={route('students.create')} className="flex items-center gap-2.5 px-4 py-2.5 font-['Inter',sans-serif] text-sm text-[var(--glass-ink-body)] hover:bg-[var(--glass-hover)]">
                                        <UserPlusIcon className="h-4 w-4 text-[var(--glass-brass)]" /> {t('exec.quick_action_student', 'Register Student')}
                                    </Link>
                                )}
                                {has('manage-staff') && (
                                    <Link href={route('staff.create')} className="flex items-center gap-2.5 px-4 py-2.5 font-['Inter',sans-serif] text-sm text-[var(--glass-ink-body)] hover:bg-[var(--glass-hover)]">
                                        <UserGroupIcon className="h-4 w-4 text-[var(--glass-brass)]" /> {t('exec.quick_action_staff', 'Add Staff Member')}
                                    </Link>
                                )}
                                {has('manage-invoices') && (
                                    <Link href={route('invoices.wizard')} className="flex items-center gap-2.5 px-4 py-2.5 font-['Inter',sans-serif] text-sm text-[var(--glass-ink-body)] hover:bg-[var(--glass-hover)]">
                                        <DocumentPlusIcon className="h-4 w-4 text-[var(--glass-brass)]" /> {t('exec.quick_action_invoice', 'New Invoice')}
                                    </Link>
                                )}
                                {has('payroll-manage') && (
                                    <Link href={route('payroll-runs.index')} className="flex items-center gap-2.5 px-4 py-2.5 font-['Inter',sans-serif] text-sm text-[var(--glass-ink-body)] hover:bg-[var(--glass-hover)]">
                                        <BanknotesIcon className="h-4 w-4 text-[var(--glass-brass)]" /> {t('exec.quick_action_payroll', 'Run Payroll')}
                                    </Link>
                                )}
                            </Dropdown.Content>
                        </Dropdown>
                    )}
                </div>

                <div className="mb-6"><FlashMessages /></div>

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
                                        <div className="mt-3 space-y-1 font-['Inter',sans-serif] text-[12px] text-[var(--glass-ink-muted)]">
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
                                                className="mt-3 inline-flex items-center gap-1 font-['Inter',sans-serif] text-[13px] font-semibold text-[var(--glass-brass-text)] hover:underline disabled:opacity-60"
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
                                <h2 className="font-['Playfair_Display',serif] text-lg font-semibold text-[var(--glass-ink)]">{t('exec.chart_title', 'Tuition revenue vs. operating expenses')}</h2>
                                <p className="mb-4 font-['Inter',sans-serif] text-sm text-[var(--glass-ink-muted)]">{t('exec.chart_subtitle', 'Last 6 months, cash actually collected and paid out')}</p>
                                <RevenueExpenseChart series={exec.revenue_expense_series ?? []} />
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
        </div>
    );
}

export default function Dashboard({ stats }) {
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

    // Every org-admin-tier role (owner, branch_admin, auditor, accountant) shares this same bespoke
    // "warm frosted glass" page -- only teacher/parent (the two early returns above) keep their own
    // separate, giant-button home page. See DashboardController::index()'s own match arm for the
    // identical split on the data side.
    return (
        <AuthenticatedLayout header={<h2 className="text-lg font-semibold leading-tight text-stone-800 dark:text-stone-200">{t('menu.home')}</h2>}>
            <Head title={t('menu.home')} />
            <OwnerExecutiveDashboard stats={stats} />
        </AuthenticatedLayout>
    );
}
