<?php

namespace App\Http\Controllers;

use App\Models\AttendanceRecord;
use App\Models\Employee;
use App\Models\EmploymentContract;
use App\Models\Invoice;
use App\Models\InventoryItem;
use App\Models\InventoryStore;
use App\Models\LeaveRequest;
use App\Models\PayrollRun;
use App\Models\PerformanceReview;
use App\Models\StaffAttendance;
use App\Services\Finance;
use App\Models\Payment;
use App\Models\Section;
use App\Models\Student;
use App\Models\User;
use App\Support\SchoolCalendar;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

class DashboardController extends Controller
{
    public function index(Request $request): Response
    {
        $user = $request->user();
        $role = $user->getRoleNames()->first();

        // Office homes: the task tiles need one number, so it comes with the page and the tiles draw at once;
        // the overview (charts, money, every module) is a deferred prop the page fetches right after, behind
        // a placeholder -- the slowest queries never hold the first paint.
        if (! in_array($role, ['teacher', 'parent'], true)) {
            return Inertia::render('Dashboard', [
                'home' => ['pending_payments_count' => $user->can('verify-payments') ? $this->pendingPaymentsCount($user) : null],
                'stats' => Inertia::defer(fn () => [...$this->orgStats($user), 'executive' => $this->executiveStats($user)]),
            ]);
        }

        return Inertia::render('Dashboard', [
            'stats' => match ($role) {
                // Teacher/parent keep their own separate, giant-button home page (see the two early
                // returns in Pages/Dashboard.jsx) -- everyone else (owner, branch_admin, accountant,
                // auditor, and any future office-tier title) shares one PERMISSION-DRIVEN dashboard: every
                // section below is computed and gated purely on what permissions this specific account
                // holds, never on its role name. Two branch_admin accounts with different permission
                // toggles (see Staff/Wizard.jsx) see two genuinely different dashboards; a role is just
                // which tier's DEFAULT_PERMISSIONS it started from (see RolesAndPermissionsSeeder).
                'teacher' => $this->teacherStats($user),
                'parent' => $this->parentStats($user),
                default => [...$this->orgStats($user), 'executive' => $this->executiveStats($user)],
            },
        ]);
    }

    /**
     * "Notify Teachers": the executive dashboard's attendance KPI, made real -- every homeroom in the
     * actor's scope that has no attendance marked yet today gets its class teacher a one-off in-app
     * nudge (AttendanceReminderRequested), linking straight back to that section's attendance page.
     * Never automatic/scheduled (see that notification's own docblock for why) -- only ever sent
     * because a person with this permission chose, right now, to send it.
     */
    /** Every homeroom in the actor's scope, this year, with a class teacher assigned, that has not had
     *  a single attendance record taken today -- shared by notifyAttendance() (which acts on it) and
     *  executiveStats() (which just counts it for the KPI), so the two never drift apart. */
    private function unmarkedHomerooms(User $user): \Illuminate\Support\Collection
    {
        $today = SchoolCalendar::today()->toDateString();

        return Section::whereIn('id', $this->scopedSectionIds($user))
            ->whereNotNull('class_teacher_id')
            ->with('classTeacher', 'grade')
            ->get()
            ->filter(fn (Section $section) => $section->classTeacher && ! AttendanceRecord::whereDate('date', $today)
                ->whereHas('enrollment', fn ($q) => $q->where('section_id', $section->id))
                ->exists());
    }

    public function notifyAttendance(Request $request): \Illuminate\Http\RedirectResponse
    {
        $user = $request->user();
        $this->canActOnAttendance($user) || abort(403);

        $notified = 0;
        foreach ($this->unmarkedHomerooms($user) as $section) {
            $section->classTeacher->notify(new \App\Notifications\AttendanceReminderRequested($section));
            $notified++;
        }

        if ($notified === 0) {
            return back()->with('success', 'Every homeroom already has today\'s attendance marked.');
        }

        return back()->with('success', "Reminder sent to {$notified} teacher(s) who haven't taken today's attendance yet.");
    }

    /**
     * Everything beyond the base org snapshot (orgStats()) that this specific account's own permissions
     * unlock: cash flow & the 6-month revenue/expense chart (view-financial-reports or equivalent),
     * enrollment capacity (people management), a consolidated pending-approvals-and-overdue-fees action
     * list (each entry independently gated on its own approve permission, as already written below), and
     * campus activity + a 30-day action-category breakdown (view-audit-log). Every section is null when
     * this account holds none of the permission(s) it needs -- two accounts sharing the same role title
     * can and do see different pieces here, which is the whole point: the dashboard reflects this
     * person's actual authority, not a fixed template for "owner" or "branch_admin". Unlike the owner
     * (always org-wide), a branch-scoped account only ever sees its own branch, so every sub-query here
     * respects isOrgWide() the same way orgStats() does.
     */
    private function executiveStats(User $user): array
    {
        $orgWide = $user->isOrgWide();
        $branchIds = $orgWide ? $user->school->branches()->pluck('id') : collect([$user->branch_id]);
        $canFinance = $this->canSeeMoney($user);
        $canPeople = $user->can('manage-students') || $user->can('manage-classes') || $user->hasRole('auditor');
        $canAudit = $user->can('view-audit-log') || $user->hasRole('auditor');

        $cashflow = $canFinance ? Finance::cashFlow($user, SchoolCalendar::today()->subDays(30)->utc(), SchoolCalendar::today()->addDay()->utc()) : null;
        $collectedToday = $canFinance ? Finance::cashFlow($user, ...Finance::today()) : null;
        $collectedMonth = $canFinance ? Finance::cashFlow($user, ...Finance::thisMonth()) : null;

        // Capacity: only this year's sections someone actually gave a seat count -- a section nobody
        // set one for can't be called "full" or "empty", so it sits out of both sides of the ratio.
        $capacity = null;
        if ($canPeople) {
            $sections = Section::whereIn('id', $this->scopedSectionIds($user))->whereNotNull('capacity')->get(['id', 'capacity']);
            $totalCapacity = (int) $sections->sum('capacity');
            $enrolled = \App\Models\Enrollment::active()->whereIn('section_id', $sections->pluck('id'))->count();
            $capacity = $totalCapacity > 0 ? ['enrolled' => $enrolled, 'capacity' => $totalCapacity, 'pct' => round(min($enrolled, $totalCapacity) / $totalCapacity * 100, 1)] : null;
        }

        // Attendance, the last two weeks, for the overview's trend chart (same permission as the attendance KPI).
        $attendanceTrend = null;
        if ($this->canActOnAttendance($user)) {
            $sectionIds = $this->scopedSectionIds($user);
            $attendanceTrend = \App\Support\AttendanceTrend::daily(
                fn ($q) => $q->whereHas('enrollment', fn ($e) => $e->whereIn('section_id', $sectionIds))
            );
        }

        // Tuition revenue vs. operating expenses, the last 6 calendar months, oldest first. Revenue is
        // cash actually collected in the month (Finance::cashFlow's own 'received'); expenses are what
        // actually paid out that month -- finalized payroll net pay, plus supplier bill payments net of
        // their own reversals -- never what was merely billed or accrued.
        $series = [];
        if ($canFinance) {
            for ($i = 5; $i >= 0; $i--) {
                $start = SchoolCalendar::today()->startOfMonth()->subMonthsNoOverflow($i)->utc();
                $end = $start->copy()->addMonth();

                $revenue = Finance::cashFlow($user, $start, $end)['received'];

                $payroll = (float) \App\Models\Payslip::whereHas('payrollRun', fn ($q) => $q->where('school_id', $user->school_id)
                    ->whereIn('branch_id', $branchIds)
                    ->where('status', 'finalized')->where('year', $start->year)->where('month', $start->month))->sum('net_pay');

                $supplierPaid = (float) \App\Models\SupplierPayment::where('school_id', $user->school_id)
                    ->whereIn('branch_id', $branchIds)
                    ->whereDate('paid_date', '>=', $start->toDateString())->whereDate('paid_date', '<', $end->toDateString())
                    ->sum('amount');
                $supplierReversed = (float) \App\Models\SupplierPaymentReversal::whereHas('supplierPayment', fn ($q) => $q->where('school_id', $user->school_id)
                    ->whereIn('branch_id', $branchIds)
                    ->whereDate('paid_date', '>=', $start->toDateString())->whereDate('paid_date', '<', $end->toDateString()))->sum('amount');

                $series[] = [
                    'month' => $start->translatedFormat('M Y'),
                    'revenue' => round($revenue, 2),
                    'expenses' => round($payroll + max(0, $supplierPaid - $supplierReversed), 2),
                ];
            }
        }

        // One unified action list: every permission this owner personally holds that has something
        // waiting on it right now -- the same counts the folded HR/Inventory/Procurement sections
        // already compute, just surfaced together instead of three clicks away.
        // 'key' names which i18n label the client shows (Components/owner/ApprovalsOverdueList.jsx) --
        // this never sends an English label itself, the same "data only, never prose" rule every other
        // dashboard figure here already follows (see $hrStats, $requisitionStats, etc., all rendered
        // through t('dashboard.xxx') client-side).
        $actions = [];
        if ($user->can('verify-payments')) {
            $actions[] = ['key' => 'payment_proofs', 'count' => $this->pendingPaymentsCount($user), 'href' => route('payments.pending')];
        }
        if ($user->can('leave-approve')) {
            $pending = \App\Models\LeaveRequest::where('status', 'submitted')
                ->whereHas('employee', fn ($q) => $q->where('school_id', $user->school_id)->whereIn('branch_id', $branchIds))
                ->count();
            $actions[] = ['key' => 'leave_requests', 'count' => $pending, 'href' => route('leave-requests.pending')];
        }
        if ($user->can('requisition-approve')) {
            $storeIds = InventoryStore::where('school_id', $user->school_id)
                ->when(! $orgWide, fn ($q) => $q->where(fn ($q2) => $q2->whereNull('branch_id')->orWhere('branch_id', $user->branch_id)))
                ->pluck('id');
            $pending = \App\Models\Requisition::where('school_id', $user->school_id)->where('status', 'submitted')->whereIn('store_id', $storeIds)->count();
            $actions[] = ['key' => 'requisitions', 'count' => $pending, 'href' => route('requisitions.index', ['status' => 'submitted'])];
        }
        if ($user->can('purchase-approve') || $user->can('purchase-approve-large')) {
            $pending = \App\Models\PurchaseRequest::where('school_id', $user->school_id)->where('status', 'submitted')
                ->when(! $orgWide, fn ($q) => $q->where(fn ($q2) => $q2->whereNull('branch_id')->orWhere('branch_id', $user->branch_id)))
                ->count();
            $actions[] = ['key' => 'purchase_requests', 'count' => $pending, 'href' => route('purchase-requests.index', ['status' => 'submitted'])];
        }

        // Overdue fees: this year's unwaived invoices past their due date, most overdue first -- the
        // exact same isOverdue()/figures() every invoice screen already uses, never a second definition.
        $overdueInvoices = $canFinance ? Finance::invoicesFor($user)->with('student', 'items', 'payments.refunds')->get()
            ->filter(fn (Invoice $i) => $i->isOverdue())
            ->sortBy(fn (Invoice $i) => $i->dueDate())
            ->take(5)
            ->map(fn (Invoice $i) => [
                'id' => $i->id,
                'student_name' => $i->student->publicName(),
                'outstanding' => $i->figures()['outstanding'],
                'days_overdue' => (int) $i->dueDate()->diffInDays(SchoolCalendar::today()),
                'href' => route('invoices.show', $i->id),
            ])->values() : null;

        // Campus activity: the newest handful of audit entries, org-wide, read-only -- the same trail
        // AuditLogController's own index shows in full, just its latest few for a glance. The actor's
        // role rides along so the feed can show it as a tag (grouping/labelling is a presentation
        // choice the client makes; this sends the same raw facts AuditLogController does, nothing more).
        // A 30-day breakdown by action category (the part of the code before its first dot, e.g.
        // "student" from "student.promoted") rides alongside it, for the activity pie chart -- the
        // client already turns these same codes into plain-language sentences via useAuditWords(), so
        // this sends raw category codes too, never a prose label.
        $activity = null;
        $auditCategoryBreakdown = null;
        if ($canAudit) {
            $activity = \App\Models\AuditLog::where('school_id', $user->school_id)->with('user.roles')->latest('created_at')->latest('id')->limit(8)->get()
                ->map(fn (\App\Models\AuditLog $log) => [
                    'id' => $log->id,
                    'actor' => $log->user?->name ?? 'System',
                    'actor_role' => $log->user?->getRoleNames()->first(),
                    'action' => $log->action,
                    'subject_label' => $log->subject_label,
                    'created_at' => SchoolCalendar::dateTime($log->created_at, $user),
                ]);

            $auditCategoryBreakdown = \App\Models\AuditLog::where('school_id', $user->school_id)
                ->where('created_at', '>=', SchoolCalendar::today()->subDays(30))
                ->pluck('action')
                ->countBy(fn ($action) => strtok($action, '.'))
                ->map(fn ($count, $category) => ['category' => $category, 'count' => $count])
                ->values();
        }

        return [
            'net_cashflow_30d' => $cashflow['net'] ?? null,
            'collected_today' => $collectedToday['net'] ?? null,
            'collected_this_month' => $collectedMonth['net'] ?? null,
            'enrollment_capacity' => $capacity,
            'revenue_expense_series' => $canFinance ? $series : null,
            'attendance_trend' => $attendanceTrend,
            'actions' => $actions,
            'overdue_invoices' => $overdueInvoices,
            'activity' => $activity,
            'audit_category_breakdown' => $auditCategoryBreakdown,
            // Not just "nothing marked yet" (today_attendance_rate already covers that) -- this also
            // catches the mixed case, some homerooms done and others not, where the overall rate is
            // already a real number and so no longer null. null = this account can't act on or see
            // attendance at all (the same permission notifyAttendance() itself requires).
            'attendance_pending_homerooms' => $this->canActOnAttendance($user) ? $this->unmarkedHomerooms($user)->count() : null,
        ];
    }

    private function canActOnAttendance(User $user): bool
    {
        return $user->can('mark-attendance') || $user->can('view-attendance-reports');
    }

    private function pendingPaymentsCount(User $user): int
    {
        return Payment::where('status', 'pending')
            ->whereHas('invoice.student', function ($q) use ($user) {
                $q->whereIn('branch_id', $user->school->branches()->pluck('id'));
                if (! $user->isOrgWide()) {
                    $q->where('branch_id', $user->branch_id);
                }
            })->count();
    }

    private function scopedSectionIds(User $user)
    {
        $query = Section::whereIn('branch_id', $user->school->branches()->pluck('id'))
            ->whereHas('academicYear', fn ($q) => $q->where('is_current', true));

        if (! $user->isOrgWide()) {
            $query->where('branch_id', $user->branch_id);
        }

        return $query->pluck('id');
    }

    private function orgStats(User $user): array
    {
        $sectionIds = $this->scopedSectionIds($user);

        $studentsQuery = Student::where('school_id', $user->school_id)->enrolled();
        $teachersQuery = User::where('school_id', $user->school_id)->whereHas('roles', fn ($q) => $q->where('name', 'teacher'));

        if (! $user->isOrgWide()) {
            $studentsQuery->where('branch_id', $user->branch_id);
            $teachersQuery->where('branch_id', $user->branch_id);
        }

        // Attendance figures -- including the breakdown pie -- follow the same permission notifyAttendance()
        // itself requires. null = "not for you", the same convention every other module here uses.
        $marked = 0;
        $present = 0;
        $attendanceByStatus = collect();
        if ($this->canActOnAttendance($user)) {
            $today = SchoolCalendar::today()->toDateString();
            $todayRecords = AttendanceRecord::whereDate('date', $today)
                ->whereHas('enrollment', fn ($q) => $q->whereIn('section_id', $sectionIds))
                ->get();

            $marked = $todayRecords->count();
            $present = $todayRecords->whereIn('status', ['present', 'late'])->count();
            // Purely additive: a status-by-status count for the dashboard's attendance chart, alongside
            // the existing single present/absent rate -- never changes what today_attendance_rate itself means.
            $attendanceByStatus = $todayRecords->countBy('status');
        }

        // Money figures follow the same permissions as the finance screens (a front-desk registrar, who holds
        // none of them, used to be sent every fee figure and the pending-payment count regardless), so they are
        // only computed and sent to people who could open those screens anyway. null = "not for you".
        $seesMoney = $this->canSeeMoney($user);
        $money = $seesMoney ? Finance::summarize(Finance::invoicesFor($user)->get()) : null;

        return [
            'total_students' => $studentsQuery->count(),
            'total_teachers' => $teachersQuery->count(),
            'today_attendance_rate' => $marked > 0 ? round($present / $marked * 100, 1) : null,
            'today_marked' => $marked,
            'today_attendance_breakdown' => $marked > 0 ? [
                'present' => $attendanceByStatus->get('present', 0),
                'late' => $attendanceByStatus->get('late', 0),
                'absent' => $attendanceByStatus->get('absent', 0),
                'excused' => $attendanceByStatus->get('excused', 0),
                'sick' => $attendanceByStatus->get('sick', 0),
            ] : null,
            'fee_collection_rate' => $money['collection_rate'] ?? null,
            'fees_total' => $money['due'] ?? null,
            'fees_paid' => $money['collected'] ?? null,
            'outstanding_fees' => $money['outstanding'] ?? null,
            'fees_waived' => $money['waived'] ?? null,
            'fees_refunded' => $money['refunded'] ?? null,
            'pending_payments_count' => $user->can('verify-payments') ? $this->pendingPaymentsCount($user) : null,
            'inventory' => $this->inventoryStats($user),
            'requisitions' => $this->requisitionStats($user),
            'procurement' => $this->procurementStats($user),
            'assets' => $this->assetStats($user),
            'hr' => $this->hrStats($user),
            'medical' => $this->medicalStats($user),
            'library' => $this->libraryStats($user),
            'discipline' => $this->disciplineStats($user),
            'accounting' => $this->accountingStats($user),
            'security' => $this->securityStats($user),
            'demographics' => $this->studentDemographics($user),
        ];
    }

    /** Same rule everywhere a figure is "money": view-financial-reports, OR either of the two screens
     *  that imply seeing it anyway. Verifying payment proofs alone shows only the queue, never school-wide
     *  totals, so it's deliberately excluded here. */
    private function canSeeMoney(User $user): bool
    {
        return $user->can('view-financial-reports') || $user->can('manage-invoices') || $user->can('manage-fee-structures');
    }

    /** null = this person has no library access at all. Same canView() rule LibraryLoanController uses. */
    private function libraryStats(User $user): ?array
    {
        if (! $user->can('library-view') && ! $user->can('library-manage') && ! $user->hasRole('auditor')) {
            return null;
        }

        $branchIds = $user->isOrgWide() ? $user->school->branches()->pluck('id') : collect([$user->branch_id]);
        $today = SchoolCalendar::today()->toDateString();

        $active = \App\Models\LibraryLoan::where('status', 'active')->whereHas('bookCopy', fn ($q) => $q->whereIn('branch_id', $branchIds))->get(['id', 'due_date']);
        $overdue = $active->filter(fn ($l) => $l->due_date->toDateString() < $today)->count();

        $unresolvedFines = (float) \App\Models\LibraryLoan::whereIn('status', ['returned', 'lost', 'damaged'])
            ->whereNotNull('fine_amount')->whereNull('fine_paid_at')->whereNull('fine_waived_at')
            ->whereHas('bookCopy', fn ($q) => $q->whereIn('branch_id', $branchIds))
            ->sum('fine_amount');

        return [
            'active_loans' => $active->count(),
            'overdue_loans' => $overdue,
            'on_time_loans' => $active->count() - $overdue,
            'unresolved_fines' => round($unresolvedFines, 2),
        ];
    }

    /** null = this person has no discipline access at all. Same canView() rule DisciplineIncidentController uses. */
    private function disciplineStats(User $user): ?array
    {
        if (! $user->can('discipline-view') && ! $user->can('discipline-manage') && ! $user->hasRole('auditor')) {
            return null;
        }

        $branchIds = $user->isOrgWide() ? $user->school->branches()->pluck('id') : collect([$user->branch_id]);
        $since = SchoolCalendar::today()->subDays(30);

        $recent = \App\Models\DisciplineIncident::whereHas('student', fn ($q) => $q->where('school_id', $user->school_id)->whereIn('branch_id', $branchIds))
            ->where('incident_date', '>=', $since)
            ->get(['id', 'status', 'category']);

        return [
            'open' => $recent->where('status', 'open')->count(),
            'under_review' => $recent->where('status', 'under_review')->count(),
            'resolved' => $recent->where('status', 'resolved')->count(),
            'by_category' => $recent->countBy('category')->map(fn ($count, $category) => ['category' => $category, 'count' => $count])->values(),
        ];
    }

    /** null = this person has no accounting access at all. Same canView() rule AccountingOverviewController
     *  uses. Periods are school-wide (no branch_id of their own); draft entries are branch-scoped like the
     *  rest of this dashboard. */
    private function accountingStats(User $user): ?array
    {
        if (! $user->can('accounting-view') && ! $user->can('accounting-manage') && ! $user->hasRole('auditor')) {
            return null;
        }

        $branchIds = $user->isOrgWide() ? $user->school->branches()->pluck('id') : collect([$user->branch_id]);

        $openPeriod = \App\Models\AccountingPeriod::where('school_id', $user->school_id)->where('status', 'open')->orderByDesc('start_date')->first();
        $draftEntries = \App\Models\JournalEntry::where('school_id', $user->school_id)->whereIn('branch_id', $branchIds)->where('status', 'draft')->count();

        return [
            'current_period' => $openPeriod?->name,
            'draft_entries' => $draftEntries,
        ];
    }

    /** null = this person cannot open the security log at all -- its own permission, deliberately
     *  separate from view-audit-log (see SecurityLogController's own docblock for why). Not branch-scoped:
     *  neither is the security log itself. */
    private function securityStats(User $user): ?array
    {
        if (! $user->can('view-security-log') && ! $user->hasRole('auditor')) {
            return null;
        }

        $since7d = SchoolCalendar::today()->subDays(7);
        $base = \App\Models\SecurityEvent::where(fn ($q) => $q->where('school_id', $user->school_id)->orWhereNull('school_id'))
            ->where('created_at', '>=', $since7d);

        $events = $base->get(['event']);
        $concerning = ['login_failed', 'login_blocked', 'account_locked', 'rate_limited', 'ip_pressure'];

        return [
            'total_7d' => $events->count(),
            'concerning_7d' => $events->whereIn('event', $concerning)->count(),
            'by_event' => $events->countBy('event')->map(fn ($count, $event) => ['event' => $event, 'count' => $count])->values(),
        ];
    }

    /** Gender split, grade split (current enrollment), and a male/female headcount per academic year
     * (every year on record, not just the current one) -- all in this person's scope, the same scope
     * total_students already uses. Sent unconditionally (orgStats() calls this for every account that
     * reaches it) -- population counts, not a sensitive module, so there's no permission to gate it on. */
    private function studentDemographics(User $user): array
    {
        $branchIds = $user->isOrgWide() ? $user->school->branches()->pluck('id') : collect([$user->branch_id]);

        $query = Student::where('school_id', $user->school_id)->enrolled();
        if (! $user->isOrgWide()) {
            $query->where('branch_id', $user->branch_id);
        }

        $students = $query->with('currentEnrollment.section.grade')->get(['id', 'branch_id', 'gender', 'date_of_birth']);

        $byGender = $students->countBy('gender');
        $byGrade = $students
            ->groupBy(fn (Student $s) => $s->currentEnrollment?->section?->grade?->name)
            ->filter(fn ($_, $grade) => $grade !== null)
            ->map->count();

        return [
            'total' => $students->count(),
            'by_gender' => ['male' => $byGender->get('male', 0), 'female' => $byGender->get('female', 0)],
            'by_grade' => $byGrade->map(fn ($count, $grade) => ['grade' => $grade, 'count' => $count])->values(),
            'by_year_gender' => $this->genderCountsByYear($user->school_id, $branchIds),
        ];
    }

    /** One row per academic year on record (oldest first): how many male/female students had an
     * enrollment into a section of that year, in branch scope. A student who changed section mid-year
     * is counted once (distinct student per year), never once per enrollment row. */
    private function genderCountsByYear(int $schoolId, $branchIds): array
    {
        $years = \App\Models\AcademicYear::where('school_id', $schoolId)->orderBy('start_date')->get();

        return $years->map(function (\App\Models\AcademicYear $year) use ($branchIds) {
            $sectionIds = Section::where('academic_year_id', $year->id)->whereIn('branch_id', $branchIds)->pluck('id');

            $genders = \App\Models\Enrollment::whereIn('section_id', $sectionIds)
                ->with('student:id,gender')
                ->get()
                ->unique('student_id')
                ->pluck('student.gender');

            return [
                'year' => $year->name,
                'male' => $genders->filter(fn ($g) => $g === 'male')->count(),
                'female' => $genders->filter(fn ($g) => $g === 'female')->count(),
            ];
        })->values()->all();
    }

    /** null = this person has no medical-records access at all. Counts only -- never the actual medical
     * content, the same privacy discipline StudentMedicalRecordController keeps everywhere. Checked the same
     * precise way that controller's own canView() does -- view OR manage OR auditor -- since
     * canViewOrManage() alone would wrongly exclude someone who only holds the manage permission. */
    private function medicalStats(User $user): ?array
    {
        if (! $user->can('medical-records-view') && ! $user->can('medical-records-manage') && ! $user->hasRole('auditor')) {
            return null;
        }

        $branchIds = $user->isOrgWide() ? $user->school->branches()->pluck('id') : collect([$user->branch_id]);
        $studentsQuery = Student::whereIn('branch_id', $branchIds)->enrolled();

        return [
            'total_enrolled' => (clone $studentsQuery)->count(),
            'on_file' => (clone $studentsQuery)->whereHas('medicalRecord')->count(),
        ];
    }

    /** HR Module, Phase G (final phase): a snapshot across everything the module built in Phases A-F.
     * null = this person has no HR view at all. Each sub-figure inside is independently gated on its OWN
     * phase's permission, the exact same "null = not for you" convention assetStats()/requisitionStats()
     * already use -- a branch_admin who can see employees but was never given payroll-view still gets
     * employee/contract/leave figures, just not a payroll one. */
    private function hrStats(User $user): ?array
    {
        $canHr = $user->can('employee-view') || $user->can('employee-manage') || $user->hasRole('auditor');
        if (! $canHr) {
            return null;
        }

        $employeeScope = fn ($q) => $q->where('school_id', $user->school_id)
            ->when(! $user->isOrgWide(), fn ($q2) => $q2->where('branch_id', $user->branch_id));

        $totalEmployees = Employee::where($employeeScope)->where('employment_status', 'active')->count();

        $canContracts = $user->can('contract-view') || $user->can('contract-manage') || $user->hasRole('auditor');
        $contractsExpiringSoon = $canContracts
            ? EmploymentContract::where('status', 'expiring')->whereHas('employee', $employeeScope)->count()
            : null;

        $canAttendance = $user->can('staff-attendance-view') || $user->can('staff-attendance-manage') || $user->hasRole('auditor');
        $attendanceToday = null;
        if ($canAttendance) {
            $today = SchoolCalendar::today()->toDateString();
            $todayRecords = StaffAttendance::whereDate('date', $today)->whereHas('employee', $employeeScope)->get();
            $marked = $todayRecords->count();
            $present = $todayRecords->whereIn('status', ['present', 'late'])->count();
            $attendanceToday = ['marked' => $marked, 'rate' => $marked > 0 ? round($present / $marked * 100, 1) : null];
        }

        $canLeave = $user->can('leave-view') || $user->can('leave-approve') || $user->hasRole('auditor');
        $pendingLeaveRequests = $canLeave
            ? LeaveRequest::where('status', 'submitted')->whereHas('employee', $employeeScope)->count()
            : null;

        $canPerformance = $user->can('performance-view') || $user->can('performance-manage') || $user->hasRole('auditor');
        $reviewsFinalizedThisYear = $canPerformance
            ? PerformanceReview::where('status', 'finalized')->whereYear('finalized_at', now()->year)->whereHas('employee', $employeeScope)->count()
            : null;

        $canPayroll = $user->can('payroll-view') || $user->can('payroll-manage') || $user->hasRole('auditor');
        $latestPayrollRun = null;
        if ($canPayroll) {
            $run = PayrollRun::where('school_id', $user->school_id)
                ->when(! $user->isOrgWide(), fn ($q) => $q->where('branch_id', $user->branch_id))
                ->orderByDesc('year')->orderByDesc('month')->first();
            $latestPayrollRun = $run ? ['label' => $run->label(), 'status' => $run->status] : null;
        }

        return [
            'total_employees' => $totalEmployees,
            'contracts_expiring_soon' => $contractsExpiringSoon,
            'attendance_today' => $attendanceToday,
            'pending_leave_requests' => $pendingLeaveRequests,
            'reviews_finalized_this_year' => $reviewsFinalizedThisYear,
            'latest_payroll_run' => $latestPayrollRun,
        ];
    }

    /** null = this person cannot open the asset screens, so nothing is sent. */
    private function assetStats(User $user): ?array
    {
        if (! $user->canViewOrManage('asset-view')) {
            return null;
        }

        $query = \App\Models\Asset::where('school_id', $user->school_id)
            ->when(! $user->isOrgWide(), fn ($q) => $q->where(fn ($q2) => $q2->whereNull('branch_id')->orWhere('branch_id', $user->branch_id)));

        return [
            'total' => (clone $query)->count(),
            'under_repair' => (clone $query)->where('status', 'under_repair')->count(),
        ];
    }

    /** null = this person has no requisition permission at all, so nothing is sent. */
    private function requisitionStats(User $user): ?array
    {
        if (! $user->can('requisition-create') && ! $user->can('requisition-approve') && ! $user->can('requisition-issue')) {
            return null;
        }

        $pendingApprovals = null;
        if ($user->can('requisition-approve')) {
            $storeIds = InventoryStore::where('school_id', $user->school_id)
                ->when(! $user->isOrgWide(), fn ($q) => $q->where(fn ($q2) => $q2->whereNull('branch_id')->orWhere('branch_id', $user->branch_id)))
                ->pluck('id');
            $pendingApprovals = \App\Models\Requisition::where('school_id', $user->school_id)->where('status', 'submitted')->whereIn('store_id', $storeIds)->count();
        }

        $myPending = \App\Models\Requisition::where('requester_id', $user->id)->whereIn('status', ['submitted', 'approved', 'partially_issued'])->count();

        return ['pending_approvals' => $pendingApprovals, 'my_pending' => $myPending];
    }

    /** §3 hardening: Procurement had no dashboard presence at all, unlike its sibling Inventory/Requisitions
     * (see requisitionStats() above, which this mirrors exactly). null = this person holds none of the
     * procurement permissions, so nothing is sent. Counts respect the large-purchase approval threshold
     * split: a plain `purchase-approve` holder's count excludes requests that actually need
     * `purchase-approve-large`, and vice versa -- never double-counted, never shown to someone who can't
     * actually act on it. */
    private function procurementStats(User $user): ?array
    {
        $canApprove = $user->can('purchase-approve');
        $canApproveLarge = $user->can('purchase-approve-large');
        if (! $user->can('purchase-request-create') && ! $canApprove && ! $canApproveLarge) {
            return null;
        }

        $pendingApprovals = null;
        if ($canApprove || $canApproveLarge) {
            $query = \App\Models\PurchaseRequest::where('school_id', $user->school_id)->where('status', 'submitted');
            if (! $user->isOrgWide()) {
                $query->where(fn ($q) => $q->whereNull('branch_id')->orWhere('branch_id', $user->branch_id));
            }
            $pendingApprovals = $query->with('items')->get()
                ->filter(fn ($r) => $r->needsLargeApproval() ? $canApproveLarge : $canApprove)
                ->count();
        }

        $myPending = \App\Models\PurchaseRequest::where('requester_id', $user->id)->whereIn('status', ['submitted', 'approved'])->count();

        return ['pending_approvals' => $pendingApprovals, 'my_pending' => $myPending];
    }

    /** null = this person cannot open the inventory screens either, so nothing is sent (same rule as $seesMoney above). */
    private function inventoryStats(User $user): ?array
    {
        if (! $user->canViewOrManage('inventory-view')) {
            return null;
        }

        $storeIds = InventoryStore::where('school_id', $user->school_id)
            ->when(! $user->isOrgWide(), fn ($q) => $q->where(fn ($q2) => $q2->whereNull('branch_id')->orWhere('branch_id', $user->branch_id)))
            ->pluck('id');

        $items = InventoryItem::where('school_id', $user->school_id)
            ->with(['balances' => fn ($q) => $q->whereIn('store_id', $storeIds)])
            ->get();

        $lowStock = 0;
        $outOfStock = 0;
        foreach ($items as $item) {
            $onHand = $item->totalOnHand($item->balances);
            if ($onHand <= 0) {
                $outOfStock++;
            } elseif ($item->isLowStock($onHand)) {
                $lowStock++;
            }
        }

        return [
            'total_items' => $items->count(),
            'low_stock' => $lowStock,
            'out_of_stock' => $outOfStock,
        ];
    }

    private function teacherStats(User $user): array
    {
        $homerooms = Section::where('class_teacher_id', $user->id)
            ->whereHas('academicYear', fn ($q) => $q->where('is_current', true))
            ->with('grade')
            ->get();

        $today = SchoolCalendar::today()->toDateString();

        return [
            'homerooms' => $homerooms->map(function (Section $s) use ($today) {
                $rosterCount = $s->enrollments()->active()->count();
                $markedCount = AttendanceRecord::whereDate('date', $today)
                    ->whereHas('enrollment', fn ($q) => $q->where('section_id', $s->id))
                    ->count();

                return [
                    'id' => $s->id,
                    'label' => "{$s->grade->name} {$s->name}",
                    'grade' => $s->grade->name,
                    'section_name' => $s->name,
                    'roster_count' => $rosterCount,
                    'marked_count' => $markedCount,
                    'attendance_status' => $rosterCount === 0
                        ? 'empty'
                        : ($markedCount === 0 ? 'none' : ($markedCount < $rosterCount ? 'partial' : 'complete')),
                    // the class's attendance, last two weeks (the home page's small trend chart)
                    'trend' => \App\Support\AttendanceTrend::daily(
                        fn ($q) => $q->whereHas('enrollment', fn ($e) => $e->where('section_id', $s->id))
                    ),
                ];
            }),
            // classes they teach a subject in but are NOT class teacher of: their attendance belongs to that class's own teacher
            'taught_only' => $user->teachingAssignments()->with('section.grade')->get()
                ->map(fn ($a) => $a->section)
                ->filter(fn ($sec) => $sec && $sec->class_teacher_id !== $user->id)
                ->unique('id')
                ->map(fn ($sec) => "{$sec->grade->name} {$sec->name}")
                ->values(),
            'teaching_assignments' => $user->teachingAssignments()->with(['section.grade', 'subject'])->get()->map(fn ($a) => [
                'subject' => $a->subject->name,
                'section' => "{$a->section->grade->name} {$a->section->name}",
            ]),
        ];
    }

    private function attendanceRateFor(int $studentId): ?array
    {
        $records = AttendanceRecord::whereHas(
            'enrollment',
            fn ($q) => $q->where('student_id', $studentId)
                ->whereHas('section.academicYear', fn ($q2) => $q2->where('is_current', true))
        )->get();

        if ($records->isEmpty()) {
            return ['rate' => null, 'today_status' => null];
        }

        $present = $records->whereIn('status', ['present', 'late'])->count();
        $todayString = SchoolCalendar::today()->toDateString();
        $today = $records->first(fn ($r) => $r->date->format('Y-m-d') === $todayString);

        return [
            'rate' => round($present / $records->count() * 100, 1),
            'today_status' => $today?->status,
        ];
    }

    /**
     * Everything the parent's home page shows, per child of THEIR OWN (the guardian link is the only way in): the
     * class, today's attendance and the last few days, and the money for the current school year added up across
     * all of the child's bills (a child can have several once bills are made per term or month), with each bill
     * listed so a parent can open the one that is due. Only figures that already existed are used; the money is
     * Finance's, never recalculated here.
     */
    private function parentStats(User $user): array
    {
        $user->loadMissing('children.currentEnrollment.section.grade');

        return [
            'children' => $user->children->sortBy(fn (Student $c) => mb_strtolower($c->first_name))->map(function (Student $child) {
                $attendance = $this->attendanceRateFor($child->id);

                $invoices = Invoice::where('student_id', $child->id)
                    ->whereHas('academicYear', fn ($q) => $q->where('is_current', true))
                    ->with('items', 'payments.refunds')
                    ->orderBy('period_start')
                    ->get();
                $sum = Finance::summarize($invoices);
                // the bill to open first: the oldest one that still owes something, otherwise the latest
                $next = $invoices->first(fn (Invoice $i) => $i->balance() > 0) ?? $invoices->last();
                $waiting = $invoices->flatMap->payments->where('status', 'pending');

                $recent = AttendanceRecord::whereIn('enrollment_id', $child->enrollments()->pluck('enrollments.id'))
                    ->orderByDesc('date')->limit(7)->get(['date', 'status']);

                $section = $child->currentEnrollment?->section;

                return [
                    'id' => $child->id,
                    'name' => $child->fullName(),
                    'first_name' => $child->first_name,
                    'class' => $section ? "{$section->grade->name} {$section->name}" : null,
                    'attendance_rate' => $attendance['rate'],
                    'today_status' => $attendance['today_status'],
                    'recent_attendance' => $recent->map(fn ($r) => ['date' => $r->date->toDateString(), 'status' => $r->status])->values(),
                    'invoice_id' => $next?->id,
                    'invoice_total' => $invoices->isEmpty() ? null : $sum['net'],
                    'invoice_paid' => $invoices->isEmpty() ? null : $sum['collected'],
                    'balance' => $invoices->isEmpty() ? null : $sum['outstanding'],
                    'bills' => $invoices->map(function (Invoice $i) {
                        $f = $i->figures();

                        return [
                            'id' => $i->id,
                            'label' => $i->period_label ?? 'Whole year',
                            'total' => $f['net'],
                            'paid' => $f['collected'],
                            'balance' => $f['outstanding'],
                            'status' => $f['status'],
                        ];
                    })->values(),
                    'payments_waiting' => $waiting->count(),
                    'payments_waiting_amount' => round((float) $waiting->sum('amount'), 2),
                ];
            })->values(),
        ];
    }
}
