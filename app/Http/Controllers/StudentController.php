<?php

namespace App\Http\Controllers;

use App\Services\SectionCapacity;
use App\Services\SectionRecommendation;
use App\Services\StudentServices;
use App\Support\SafeUpload;
use App\Rules\SafeUploadRule;
use App\Models\AuditLog;
use App\Exports\SimpleArrayExport;
use App\Models\Enrollment;
use App\Models\Invoice;
use App\Models\OptionalService;
use App\Models\Section;
use App\Models\Student;
use App\Models\User;
use App\Support\SchoolCalendar;
use App\Support\TemporaryPassword;
use App\Http\Controllers\Concerns\PaginatesLists;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\RedirectResponse;
use Illuminate\Support\Carbon;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use App\Rules\EthiopianMobileRule;
use App\Rules\PhoneNumberRule;
use App\Rules\UniqueAccountPhone;
use App\Support\PhoneNumber;
use Inertia\Inertia;
use Inertia\Response;
use Maatwebsite\Excel\Facades\Excel;

class StudentController extends Controller
{
    use PaginatesLists;

    /**
     * "Quick find," resolved by the database: typing used to filter a copy of every student already sent to the
     * browser, which is exactly the thing that doesn't scale once a school has hundreds of students. Each typed
     * word must match the name, student ID, class, mother's name or a guardian's name (same as before, just as a
     * query instead of a client-side token scan); a phone number. however it was typed, matches a guardian's or
     * the emergency contact's number too -- still never sent to the browser just to be searched (see contacts()).
     */
    private function applyStudentSearch(Builder $query, string $term): void
    {
        $tokens = preg_split('/\s+/', mb_strtolower($term), -1, PREG_SPLIT_NO_EMPTY);
        $phoneKey = PhoneNumber::searchKey($term);
        $looksLikePhone = preg_match('/^[\d\s+()-]+$/', $term) === 1 && strlen($phoneKey) >= 4;

        $query->where(function ($outer) use ($tokens, $phoneKey, $looksLikePhone) {
            if ($tokens !== []) {
                $outer->where(function ($text) use ($tokens) {
                    foreach ($tokens as $token) {
                        $like = '%'.$token.'%';
                        $text->where(function ($t) use ($like) {
                            $t->where('first_name', 'like', $like)
                                ->orWhere('father_name', 'like', $like)
                                ->orWhere('grandfather_name', 'like', $like)
                                ->orWhere('mother_name', 'like', $like)
                                ->orWhere('student_id_number', 'like', $like)
                                ->orWhereHas('currentEnrollment.section.grade', fn ($g) => $g->where('name', 'like', $like))
                                ->orWhereHas('currentEnrollment.section', fn ($s) => $s->where('name', 'like', $like))
                                ->orWhereHas('guardians', fn ($gu) => $gu->where('name', 'like', $like));
                        });
                    }
                });
            }

            if ($looksLikePhone) {
                $outer->orWhere(function ($p) use ($phoneKey) {
                    $p->where('emergency_contact', 'like', "%{$phoneKey}%")
                        ->orWhereHas('guardians', fn ($g) => $g->where('phone', 'like', "%{$phoneKey}%"));
                });
            }
        });
    }

    public function index(Request $request): Response
    {
        $request->user()->canViewOrManage('manage-students') || abort(403);
        $user = $request->user();

        $query = Student::query()
            ->where('school_id', $user->school_id)
            ->with(['branch', 'currentEnrollment.section.grade', 'guardians']);

        if (! $user->isOrgWide()) {
            $query->where('branch_id', $user->branch_id);
        }

        // The directory's quick-filter pills: 'all' (default) leaves every status in; 'active'/'withdrawn'
        // narrow to just that one. A grade filter narrows to that grade's CURRENT enrollment -- a student
        // with no current section never matches a specific grade (they already show as "Unassigned").
        $status = $request->query('status', 'all');
        if (in_array($status, ['active', 'withdrawn'], true)) {
            $query->where('status', $status);
        }
        if ($gradeId = $request->query('grade_id')) {
            $query->whereHas('currentEnrollment.section', fn ($q) => $q->where('grade_id', (int) $gradeId));
        }

        $term = trim((string) $request->query('q', ''));
        if ($term !== '') {
            $this->applyStudentSearch($query, $term);
            $query->orderBy('first_name');
        } else {
            // nothing typed yet: the most recently enrolled first, same idea as before, now a real page instead
            // of a client-side slice of everyone
            $query->orderByDesc('id');
        }

        // Right after registering, the list opens on a confirmation for that student (see store()).
        $justRegistered = null;
        if ($newId = $request->session()->get('registered_student')) {
            $new = Student::where('school_id', $user->school_id)
                ->when(! $user->isOrgWide(), fn ($q) => $q->where('branch_id', $user->branch_id))
                ->with(['currentEnrollment.section.grade', 'guardians'])
                ->find($newId);
            if ($new) {
                $justRegistered = [
                    'id' => $new->id,
                    'name' => $new->fullName(),
                    'student_id_number' => $new->student_id_number,
                    'section' => $new->currentEnrollment
                        ? "{$new->currentEnrollment->section->grade->name} {$new->currentEnrollment->section->name}"
                        : null,
                    'guardians' => $new->guardians->pluck('name'),
                ];
            }
        }

        $paginator = $query->paginate($this->perPage($request, default: 20))->withQueryString();

        $students = $paginator->getCollection()->map(fn (Student $s) => [
            'id' => $s->id,
            'student_id_number' => $s->student_id_number,
            'name' => $s->fullName(),
            'photo_url' => $s->photo_path ? Storage::disk('public')->url($s->photo_path) : null,
            'gender' => $s->gender,
            'age' => $s->age(),
            'status' => $s->status,
            'branch' => $s->branch->name,
            'section' => $s->currentEnrollment
                ? "{$s->currentEnrollment->section->grade->name} {$s->currentEnrollment->section->name}"
                : 'Unassigned',
            'grade' => $s->currentEnrollment?->section->grade->name,
            'section_name' => $s->currentEnrollment?->section->name,
            'guardians' => $s->guardians->pluck('name'),
            'mother_name' => $s->mother_name,
        ])->values();

        // The quick-filter pill counts (All / Active / Withdrawn) are always the WHOLE roster's, independent
        // of whatever is currently typed or filtered -- otherwise "Active (12)" would shrink every time a
        // search narrowed the table, which would read as if 32 active students had vanished.
        $scopeCount = fn (?string $forStatus) => Student::where('school_id', $user->school_id)
            ->when(! $user->isOrgWide(), fn ($q) => $q->where('branch_id', $user->branch_id))
            ->when($forStatus, fn ($q) => $q->where('status', $forStatus))
            ->count();

        return Inertia::render('Students/Index', [
            'students' => $students,
            'studentsMeta' => $this->paginationMeta($paginator),
            'q' => $term,
            'status' => $status,
            'gradeId' => $gradeId ? (int) $gradeId : null,
            'statusCounts' => [
                'all' => $scopeCount(null),
                'active' => $scopeCount('active'),
                'withdrawn' => $scopeCount('withdrawn'),
            ],
            'grades' => \App\Models\Grade::where('school_id', $user->school_id)->orderBy('sort_order')->orderBy('name')->get(['id', 'name']),
            'justRegistered' => $justRegistered,
            'canManage' => $user->can('manage-students'),
        ]);
    }

    /**
     * The parent / guardian names and phone numbers of the few students a search is showing (JSON, at most 20 ids).
     * The search page never receives everyone's numbers: it asks for exactly the results on screen, and only people who
     * manage students get an answer, inside their own school and branch (an id outside that is simply left out).
     */
    public function contacts(Request $request)
    {
        $user = $request->user();
        $user->can('manage-students') || abort(403);

        $ids = collect(explode(',', (string) $request->query('ids')))
            ->map(fn ($id) => (int) $id)->filter()->unique()->take(20)->values();

        $students = Student::query()
            ->where('school_id', $user->school_id)
            ->whereIn('id', $ids)
            ->when(! $user->isOrgWide(), fn ($q) => $q->where('branch_id', $user->branch_id))
            ->with('guardians')
            ->get();

        return response()->json(['contacts' => $students->mapWithKeys(fn (Student $s) => [
            $s->id => $s->guardians->map(fn ($g) => [
                'name' => $g->name,
                'relationship' => Student::relationshipLabel($g->pivot->relationship),
                'phone' => $g->phone ? PhoneNumber::display($g->phone) : null,
            ])->values(),
        ])]);
    }

    public function export(Request $request)
    {
        $request->user()->canViewOrManage('manage-students') || abort(403);
        $user = $request->user();

        $query = Student::query()
            ->where('school_id', $user->school_id)
            ->with(['branch', 'currentEnrollment.section.grade', 'guardians', 'optionalServices']);

        if (! $user->isOrgWide()) {
            $query->where('branch_id', $user->branch_id);
        }

        $students = $query->orderBy('first_name')->get();

        // One query for every current-year invoice rather than N+1 --
        // matched back to each student by student_id below.
        $invoicesByStudent = Invoice::whereIn('student_id', $students->pluck('id'))
            ->whereHas('academicYear', fn ($q) => $q->where('is_current', true))
            ->with('items', 'payments')
            ->get()
            ->keyBy('student_id');

        $rows = [
            [$user->school->name],
            ['Student List — '.SchoolCalendar::date(SchoolCalendar::today(), $user)],
            ['Student ID', 'Name', 'Gender', 'Status', 'Branch', 'Section', 'Guardian(s)', 'Fee Status', 'Optional Services'],
        ];

        foreach ($students as $s) {
            $invoice = $invoicesByStudent->get($s->id);
            $rows[] = [
                $s->student_id_number,
                $s->fullName(),
                $s->gender,
                $s->status,
                $s->branch->name,
                $s->currentEnrollment ? "{$s->currentEnrollment->section->grade->name} {$s->currentEnrollment->section->name}" : 'Unassigned',
                $s->guardians->pluck('name')->implode(', '),
                $invoice ? str_replace('_', ' ', $invoice->statusLabel()) : 'No invoice',
                $s->optionalServices->pluck('name')->implode(', ') ?: 'None',
            ];
        }

        return Excel::download(new SimpleArrayExport($rows, 'Students'), 'students.xlsx');
    }

    public function create(Request $request): Response
    {
        $request->user()->can('manage-students') || abort(403);
        $user = $request->user();

        $sectionsQuery = Section::query()
            ->whereIn('branch_id', $user->school->branches()->pluck('id'))
            ->whereHas('academicYear', fn ($q) => $q->where('is_current', true))
            ->with(['grade', 'classTeacher:id,name']);

        if (! $user->isOrgWide()) {
            $sectionsQuery->where('branch_id', $user->branch_id);
        }

        $branchesQuery = $user->school->branches();
        if (! $user->isOrgWide()) {
            $branchesQuery->whereKey($user->branch_id);
        }

        return Inertia::render('Students/Create', [
            'guardianRelationships' => Student::GUARDIAN_RELATIONSHIPS,
            'branches' => $branchesQuery->get(['id', 'name'])->all(),
            'sections' => SectionRecommendation::annotate($sectionsQuery->get()->map(fn (Section $s) => [
                'id' => $s->id,
                'label' => "{$s->grade->name} {$s->name}",
                'grade' => $s->grade->name,
                'grade_order' => $s->grade->sort_order,
                'name' => $s->name,
                'teacher' => $s->classTeacher?->name,
                'branch_id' => $s->branch_id,
            ] + SectionCapacity::describe($s))),
            'canOverrideCapacity' => $user->can('override-section-capacity'),
            'canManageServices' => $user->can('manage-invoices'),
            'services' => $user->can('manage-invoices') ? $this->servicesForCreate($user) : [],
        ]);
    }

    /** Opt-in services of the current year in every branch this user may register students into. */
    private function servicesForCreate(User $user): array
    {
        $year = $user->school->academicYears()->where('is_current', true)->first();
        if (! $year) {
            return [];
        }

        $query = OptionalService::where('academic_year_id', $year->id)
            ->whereIn('branch_id', $user->school->branches()->pluck('id'));
        if (! $user->isOrgWide()) {
            $query->where('branch_id', $user->branch_id);
        }

        return $query->orderBy('name')->get()->map(fn (OptionalService $s) => [
            'id' => $s->id,
            'branch_id' => $s->branch_id,
            'name' => $s->name,
            'category' => $s->category,
            'amount' => $s->amount,
            'frequency' => $s->frequency,
        ])->all();
    }

    public function store(Request $request): RedirectResponse
    {
        $request->user()->can('manage-students') || abort(403);
        $user = $request->user();

        $this->ageToDateOfBirth($request);

        $validated = $request->validate([
            'first_name' => ['required', 'string', 'max:255'],
            'father_name' => ['nullable', 'string', 'max:255'],
            'grandfather_name' => ['nullable', 'string', 'max:255'],
            'mother_name' => ['nullable', 'string', 'max:255'],
            'gender' => ['required', 'in:male,female'],
            'age' => $this->ageRules(),
            'date_of_birth' => $this->dateOfBirthRules(),
            'address' => ['nullable', 'string', 'max:255'],
            'kebele' => ['nullable', 'string', 'max:255'],
            'city' => ['nullable', 'string', 'max:255'],
            // Not required by default -- but with no guardian being linked (guardian_mode:none), this is the
            // only contact the school will have for this child, so it stops being optional.
            'emergency_contact' => ['required_if:guardian_mode,none', 'nullable', 'string', 'max:50', new PhoneNumberRule],
            'previous_school' => ['nullable', 'string', 'max:255'],
            'enrollment_date' => ['required', 'date', 'after_or_equal:date_of_birth'],
            // A class can be decided later (e.g. after a placement assessment): give a section now, or just a
            // branch and place them in a section afterward (see transfer()). Never both missing.
            'section_id' => ['nullable', 'integer', 'required_without:branch_id'],
            'branch_id' => ['nullable', 'integer', 'required_without:section_id'],
            'override_capacity' => ['nullable', 'boolean'],
            'override_reason' => ['nullable', 'string', 'max:500'],
            'guardian_mode' => ['required', 'in:existing,new,none'],
            'guardian_phone' => [
                'required_if:guardian_mode,existing,new', 'nullable', 'string', 'max:50', new EthiopianMobileRule,
                Rule::when($request->input('guardian_mode') === 'new', [new UniqueAccountPhone]),
            ],
            'guardian_name' => ['required_if:guardian_mode,new', 'nullable', 'string', 'max:255'],
            'guardian_relationship' => ['required_if:guardian_mode,existing,new', 'nullable', Rule::in(array_keys(Student::GUARDIAN_RELATIONSHIPS))],
            'service_ids' => ['nullable', 'array', 'max:20'],
            'service_ids.*' => ['integer', 'distinct'],
            'photo' => ['nullable', 'file', 'max:2048', new SafeUploadRule(['jpg', 'png'])],
        ]);

        // A class can be decided later: $section stays null and $branchId is taken straight from the form
        // instead of derived from a section. Everything below that only makes sense for an enrolled student
        // (capacity, services) is simply skipped; the student is placed afterward via transfer(), which
        // already tolerates "no current enrollment yet" (a student freshly registered this way looks no
        // different, structurally, from one who was withdrawn and is being placed again).
        $section = isset($validated['section_id'])
            ? Section::whereKey($validated['section_id'])->firstOrFail()
            : null;
        $branchId = $section->branch_id ?? $validated['branch_id'];
        $branchIds = $user->school->branches()->pluck('id');
        abort_unless($branchIds->contains($branchId), 403);
        if (! $user->isOrgWide()) {
            abort_unless($branchId === $user->branch_id, 403);
        }

        // Opt-in services chosen at registration: same permission, branch and one-transport rules as on the profile.
        // Only possible once a class is actually chosen (services are section/branch-specific).
        $services = collect();
        if ($section && ! empty($validated['service_ids'])) {
            $user->can('manage-invoices') || abort(403);
            $services = OptionalService::whereIn('id', $validated['service_ids'])
                ->where('branch_id', $section->branch_id)
                ->whereHas('academicYear', fn ($q) => $q->where('is_current', true))
                ->get();
            if ($services->count() !== count($validated['service_ids'])) {
                throw ValidationException::withMessages(['service_ids' => 'One of the chosen services is not available for the chosen class.']);
            }
            if ($services->where('category', 'transport')->count() > 1) {
                throw ValidationException::withMessages(['service_ids' => 'A student can use only one transport route.']);
            }
        }

        $student = DB::transaction(function () use ($validated, $section, $branchId, $user, $services) {
            // a seat must be free (or auto-placed over it) BEFORE the student is created -- only when a class was actually chosen
            if ($section) {
                SectionCapacity::claim($section, 1, $user, (bool) ($validated['override_capacity'] ?? false), $validated['override_reason'] ?? null);
            }

            $student = Student::create([
                'school_id' => $user->school_id,
                'branch_id' => $branchId,
                'student_id_number' => $this->nextStudentIdNumber($user->school_id, $validated['enrollment_date']),
                'first_name' => $validated['first_name'],
                'father_name' => $validated['father_name'] ?? null,
                'grandfather_name' => $validated['grandfather_name'] ?? null,
                'mother_name' => $validated['mother_name'] ?? null,
                'gender' => $validated['gender'],
                'date_of_birth' => $validated['date_of_birth'] ?? null,
                'address' => $validated['address'] ?? null,
                'kebele' => $validated['kebele'] ?? null,
                'city' => $validated['city'] ?? null,
                'emergency_contact' => $validated['emergency_contact'] ?? null,
                'previous_school' => $validated['previous_school'] ?? null,
                'enrollment_date' => $validated['enrollment_date'],
                'status' => 'active',
                'id_card_token' => Student::newCardToken(),
            ]);

            if ($section) {
                Enrollment::create([
                    'student_id' => $student->id,
                    'section_id' => $section->id,
                    'enrolled_on' => $validated['enrollment_date'],
                    'status' => 'active',
                ]);
            }

            if ($validated['guardian_mode'] !== 'none') {
                $guardian = $this->resolveGuardian($user, $validated);
                $student->guardians()->attach($guardian->id, ['relationship' => $validated['guardian_relationship']]);
                AuditLog::record($user, 'student.guardian_linked', $student, null, ['guardian' => $guardian->name, 'relationship' => $validated['guardian_relationship']]);
            }

            foreach ($services as $service) {
                StudentServices::enroll($user, $student, $service, null, false);
            }

            return $student;
        });

        // The photo is optional and never holds up a registration: the record is already saved, so a photo that
        // cannot be stored is reported and can be added again from the profile.
        $photoProblem = null;
        if ($request->hasFile('photo')) {
            try {
                $this->storePhoto($student, $request->file('photo'));
            } catch (\RuntimeException) {
                $photoProblem = 'The student was registered, but the photo could not be saved. Open the profile to add it again.';
            }
        }

        $redirect = redirect()->route('students.index')
            ->with('success', "{$student->fullName()} enrolled as {$student->student_id_number}.")
            ->with('registered_student', $student->id);

        return $photoProblem ? $redirect->with('warning', $photoProblem) : $redirect;
    }

    public function edit(Request $request, Student $student): Response
    {
        $user = $request->user();
        $user->canViewOrManage('manage-students') || abort(403);
        $this->assertInScope($user, $student);

        $student->load(['currentEnrollment.section.grade', 'guardians', 'optionalServices']);

        $currentYear = $user->school->academicYears()->where('is_current', true)->first();
        $enrolledById = $student->optionalServices->keyBy('id');
        $availableServices = $currentYear
            ? OptionalService::where('branch_id', $student->branch_id)
                ->where('academic_year_id', $currentYear->id)
                ->get()
                ->map(fn (OptionalService $s) => [
                    'id' => $s->id,
                    'name' => $s->name,
                    'category' => $s->category,
                    'amount' => $s->amount,
                    'custom_amount' => $enrolledById->get($s->id)?->pivot->custom_amount,
                    'frequency' => $s->frequency,
                    'enrolled' => $enrolledById->has($s->id),
                    'enrolled_on' => $enrolledById->get($s->id)?->pivot->enrolled_on,
                ])
            : collect();

        $transferSections = $currentYear
            ? SectionRecommendation::annotate(Section::where('branch_id', $student->branch_id)
                ->where('academic_year_id', $currentYear->id)
                ->where('id', '!=', $student->currentEnrollment?->section_id)
                ->with(['grade', 'classTeacher:id,name'])
                ->get()
                ->map(fn (Section $s) => ['id' => $s->id, 'label' => "{$s->grade->name} {$s->name}", 'grade' => $s->grade->name, 'grade_order' => $s->grade->sort_order, 'name' => $s->name, 'teacher' => $s->classTeacher?->name] + SectionCapacity::describe($s)))
            : collect();

        return Inertia::render('Students/Edit', [
            'student' => [
                'id' => $student->id,
                'student_id_number' => $student->student_id_number,
                'first_name' => $student->first_name,
                'father_name' => $student->father_name,
                'grandfather_name' => $student->grandfather_name,
                'mother_name' => $student->mother_name,
                'gender' => $student->gender,
                'age' => $student->age(),
                'address' => $student->address,
                'kebele' => $student->kebele,
                'city' => $student->city,
                'emergency_contact' => PhoneNumber::display($student->emergency_contact),
                'previous_school' => $student->previous_school,
                'status' => $student->status,
                'withdrawn_on' => $student->withdrawn_on?->toDateString(),
                'withdrawal_reason' => $student->withdrawal_reason,
                'photo_url' => $student->photo_path ? Storage::disk('public')->url($student->photo_path) : null,
                'section' => $student->currentEnrollment
                    ? "{$student->currentEnrollment->section->grade->name} {$student->currentEnrollment->section->name}"
                    : null,
                'guardians' => $student->guardians->map(fn ($g) => [
                    'id' => $g->id,
                    'active' => ($g->status ?? 'active') === 'active',
                    'name' => $g->name,
                    'email' => $g->email,
                    // a parent's number is what a front desk needs to call them; only shown to people who manage students
                    'phone' => $user->can('manage-students') && $g->phone ? PhoneNumber::display($g->phone) : null,
                    'relationship' => $g->pivot->relationship,
                    'relationship_label' => Student::relationshipLabel($g->pivot->relationship),
                ]),
            ],
            'guardianRelationships' => Student::GUARDIAN_RELATIONSHIPS,
            'availableServices' => $availableServices,
            'transferSections' => $transferSections,
            'canOverrideCapacity' => $user->can('override-section-capacity'),
            'canManage' => $user->can('manage-students'),
            'minWithdrawDate' => $student->enrollment_date->toDateString(),
            'canManageServices' => $user->can('manage-invoices'),
            // Capability flags only -- never the medical data itself. See StudentMedicalRecordController.
            'canViewMedical' => $user->can('medical-records-view') || $user->can('medical-records-manage') || $user->hasRole('auditor'),
            // Capability flag only -- never the incident content itself. See DisciplineIncidentController.
            'canViewDiscipline' => $user->can('discipline-view') || $user->can('discipline-manage') || $user->hasRole('auditor'),
            // Capability flag only -- never the message content itself. See ParentMessageController.
            'canMessage' => Gate::forUser($user)->allows('viewMessages', $student),
        ]);
    }

    /**
     * The only way to withdraw a student. Needs an effective date (today
     * or earlier, not before they enrolled) and a reason; see
     * Student::withdraw() for what that closes, waives and preserves.
     */
    public function withdraw(Request $request, Student $student): RedirectResponse
    {
        $user = $request->user();
        $user->can('manage-students') || abort(403);
        $this->assertInScope($user, $student);

        if (! in_array($student->status, Student::ENROLLED_STATUSES, true)) {
            return back()->withErrors(['effective_date' => 'This student is not currently enrolled.']);
        }

        $validated = $request->validate([
            'effective_date' => ['required', 'date', 'before_or_equal:'.SchoolCalendar::today()->toDateString(), 'after_or_equal:'.$student->enrollment_date->toDateString()],
            'reason' => ['required', 'string', 'min:3', 'max:500'],
        ]);

        $result = $student->withdraw(Carbon::parse($validated['effective_date']), $validated['reason'], $user);

        $note = "{$student->fullName()} withdrawn effective {$validated['effective_date']}. "
            ."{$result['waived']} later unpaid invoice(s) waived";
        if ($result['kept_with_payments'] > 0) {
            $note .= ", {$result['kept_with_payments']} later invoice(s) left as-is because they already have payments — review them";
        }

        return redirect()->route('students.index')->with('success', $note.'.');
    }

    /**
     * Moves a single student to a different section mid-year --
     * distinct from the bulk, year-end Promote Students tool. The old
     * enrollment is marked "transferred" (not "completed", which
     * stays reserved for a normal end-of-year promotion) so the two
     * kinds of section change are always distinguishable in history.
     */
    public function transfer(Request $request, Student $student): RedirectResponse
    {
        $user = $request->user();
        $user->can('manage-students') || abort(403);
        $this->assertInScope($user, $student);

        $validated = $request->validate([
            'to_section_id' => ['required', 'integer'],
            'override_capacity' => ['nullable', 'boolean'],
            'override_reason' => ['nullable', 'string', 'max:500'],
        ]);

        $toSection = Section::whereKey($validated['to_section_id'])->firstOrFail();
        abort_unless($toSection->branch_id === $student->branch_id, 422);

        if (! in_array($student->status, Student::ENROLLED_STATUSES, true)) {
            return back()->withErrors(['to_section_id' => 'Set the student back to active before placing them in a section.']);
        }

        $current = $student->currentEnrollment;
        if ($current && $current->section_id === $toSection->id) {
            return back()->withErrors(['to_section_id' => 'Student is already in that section.']);
        }

        $fromLabel = $current?->section ? trim($current->section->grade->name.' '.$current->section->name) : null;

        // The enrollment rows change as part of ONE transfer, so ONE entry describes it.
        AuditLog::suspended(fn () => DB::transaction(function () use ($student, $current, $toSection, $user, $validated) {
            SectionCapacity::claim($toSection, 1, $user, (bool) ($validated['override_capacity'] ?? false), $validated['override_reason'] ?? null, 'to_section_id');

            if ($current) {
                $current->update(['status' => 'transferred']);
            }

            $existing = Enrollment::where('student_id', $student->id)
                ->where('section_id', $toSection->id)
                ->first();

            if ($existing) {
                $existing->update(['status' => 'active', 'enrolled_on' => SchoolCalendar::today()->toDateString()]);
            } else {
                Enrollment::create([
                    'student_id' => $student->id,
                    'section_id' => $toSection->id,
                    'enrolled_on' => SchoolCalendar::today()->toDateString(),
                    'status' => 'active',
                ]);
            }
        }));

        AuditLog::record($user, 'student.transferred', $student, ['section' => $fromLabel], ['section' => trim($toSection->grade->name.' '.$toSection->name)]);

        return back()->with('success', "{$student->fullName()} transferred to {$toSection->grade->name} {$toSection->name}.");
    }

    public function update(Request $request, Student $student): RedirectResponse
    {
        $request->user()->can('manage-students') || abort(403);
        $this->assertInScope($request->user(), $student);

        $this->ageToDateOfBirth($request);

        $validated = $request->validate([
            'first_name' => ['required', 'string', 'max:255'],
            'father_name' => ['nullable', 'string', 'max:255'],
            'grandfather_name' => ['nullable', 'string', 'max:255'],
            'mother_name' => ['nullable', 'string', 'max:255'],
            'gender' => ['required', 'in:male,female'],
            'age' => $this->ageRules(),
            'date_of_birth' => $this->dateOfBirthRules(),
            'address' => ['nullable', 'string', 'max:255'],
            'kebele' => ['nullable', 'string', 'max:255'],
            'city' => ['nullable', 'string', 'max:255'],
            'emergency_contact' => ['nullable', 'string', 'max:50', new PhoneNumberRule],
            'previous_school' => ['nullable', 'string', 'max:255'],
            'status' => ['required', 'in:active,transferred,graduated,withdrawn,suspended,expelled,inactive'],
        ]);

        $status = $validated['status'];
        unset($validated['status']);

        if ($status === 'withdrawn' && $student->status !== 'withdrawn') {
            return back()->withErrors(['status' => 'Use the Withdraw button — it records the date and reason and stops billing.']);
        }

        DB::transaction(function () use ($student, $status, $request, $validated) {
            $student->update($validated);
            if ($status !== $student->status) {
                // going back to "active" re-opens the enrolment they left, which takes a seat again
                if ($status === 'active') {
                    $reopens = $student->reopenableEnrollment();
                    if ($reopens) {
                        SectionCapacity::claim($reopens->section, 1, $request->user(), $request->boolean('override_capacity'), $request->input('override_reason'), 'status');
                    }
                }

                $student->changeStatus($status);
            }
        });

        return back()->with('success', 'Student record updated.');
    }

    public function uploadPhoto(Request $request, Student $student): RedirectResponse
    {
        $request->user()->can('manage-students') || abort(403);
        $this->assertInScope($request->user(), $student);

        $validated = $request->validate([
            'photo' => ['required', 'file', 'max:2048', new SafeUploadRule(['jpg', 'png'])],
        ]);

        try {
            $this->storePhoto($student, $validated['photo']);
        } catch (\RuntimeException $e) {
            throw ValidationException::withMessages(['photo' => 'This photo could not be saved. Please choose another one.']);
        }

        return back()->with('success', 'Photo updated.');
    }

    /** Takes the student's photo away (the record and everything else stay). Same permission and branch as adding one. */
    public function removePhoto(Request $request, Student $student): RedirectResponse
    {
        $request->user()->can('manage-students') || abort(403);
        $this->assertInScope($request->user(), $student);

        if (! $student->photo_path) {
            return back()->with('success', 'There was no photo to remove.');
        }

        $old = $student->photo_path;
        $student->update(['photo_path' => null]);
        Storage::disk('public')->delete($old);

        return back()->with('success', 'Photo removed.');
    }

    /**
     * The one place a student photo is stored: decoded, shrunk and re-encoded under a random name (the same behaviour
     * as before). The new file is written first and the old one deleted only once the record points at the new one,
     * so a failure never leaves a student without a photo they had.
     */
    private function storePhoto(Student $student, \Illuminate\Http\UploadedFile $file): void
    {
        $old = $student->photo_path;
        $path = SafeUpload::storePublicImage($file, 'student-photos', 800);
        $student->update(['photo_path' => $path]);

        if ($old) {
            Storage::disk('public')->delete($old);
        }
    }

    public function addGuardian(Request $request, Student $student): RedirectResponse
    {
        $request->user()->can('manage-students') || abort(403);
        $this->assertInScope($request->user(), $student);

        $validated = $request->validate([
            'guardian_mode' => ['required', 'in:existing,new'],
            'guardian_phone' => [
                'required', 'string', 'max:50', new EthiopianMobileRule,
                Rule::when($request->input('guardian_mode') === 'new', [new UniqueAccountPhone]),
            ],
            'guardian_name' => ['required_if:guardian_mode,new', 'nullable', 'string', 'max:255'],
            'guardian_relationship' => ['required', Rule::in(array_keys(Student::GUARDIAN_RELATIONSHIPS))],
        ]);

        $guardian = $this->resolveGuardian($request->user(), $validated);

        if ($student->guardians()->where('parent_id', $guardian->id)->exists()) {
            return back()->withErrors(['guardian_phone' => 'This guardian is already linked to this student.']);
        }

        $student->guardians()->attach($guardian->id, ['relationship' => $validated['guardian_relationship']]);
        AuditLog::record($request->user(), 'student.guardian_linked', $student, null, ['guardian' => $guardian->name, 'relationship' => $validated['guardian_relationship']]);

        return back()->with('success', "{$guardian->name} linked as ".strtolower(Student::relationshipLabel($validated['guardian_relationship'])).'.');
    }

    public function removeGuardian(Request $request, Student $student, User $guardian): RedirectResponse
    {
        $request->user()->can('manage-students') || abort(403);
        $this->assertInScope($request->user(), $student);

        $student->guardians()->detach($guardian->id);
        AuditLog::record($request->user(), 'student.guardian_unlinked', $student, ['guardian' => $guardian->name], null);

        return back()->with('success', 'Guardian unlinked.');
    }

    /**
     * A guardian account signs in the same way a parent account created from the Parents page does: phone number,
     * no email required. "existing" finds an already-registered parent by phone; "new" creates one on the spot with
     * a system-generated temporary password, handed to the registrar once (TemporaryPassword::handOver) exactly like
     * ParentController::store() -- there is only ever one way a guardian account is born, whichever screen started it.
     */
    private function resolveGuardian($actor, array $data): User
    {
        $canonical = PhoneNumber::normalizeMobile($data['guardian_phone']);

        if ($data['guardian_mode'] === 'existing') {
            $guardian = User::where('school_id', $actor->school_id)
                ->where('login_phone', $canonical)
                ->whereHas('roles', fn ($q) => $q->where('name', 'parent'))
                ->first();

            abort_unless($guardian, 422, 'No parent account found with that phone number.');

            return $guardian;
        }

        $temporary = TemporaryPassword::make();

        try {
            $guardian = User::create([
                'school_id' => $actor->school_id,
                'branch_id' => null,
                'name' => $data['guardian_name'],
                'phone' => $canonical,
                'login_phone' => $canonical,
                'password' => $temporary,
                'must_change_password' => true,
                'status' => 'active',
            ]);
        } catch (\Illuminate\Database\UniqueConstraintViolationException) {
            throw ValidationException::withMessages(['guardian_phone' => 'This phone number already belongs to another account. Check the number, or link the existing parent instead.']);
        }

        $guardian->assignTier('parent');

        TemporaryPassword::handOver($guardian, $temporary, []);

        return $guardian;
    }

    /** Not in the future, and not implausibly old for a school student. */
    private function dateOfBirthRules(): array
    {
        return ['nullable', 'date', 'before_or_equal:'.SchoolCalendar::today()->toDateString(), 'after:'.SchoolCalendar::today()->subYears(40)->toDateString()];
    }

    private function ageRules(): array
    {
        return ['nullable', 'integer', 'min:0', 'max:40'];
    }

    /**
     * Registration/edit ask for an age in whole years, not an exact birthdate -- most staff and parents
     * know a child's age, not their precise date of birth. Converted to an approximate `date_of_birth`
     * (today minus N years) and merged into the request BEFORE validation runs, so every existing rule
     * that already depends on `date_of_birth` (this method's own range check, `enrollment_date`'s
     * `after_or_equal:date_of_birth`, and every live age calculation via `Student::ageOn()`) keeps working
     * completely unchanged against a real date -- nothing downstream needs to know age was typed instead
     * of a birthdate. The exact day/month is therefore never exact, only the whole-year age is -- the same
     * thing `Student::ageOn()`'s own docblock already says is the only value anything in this app relies on.
     */
    private function ageToDateOfBirth(Request $request): void
    {
        if ($request->filled('age')) {
            $request->merge(['date_of_birth' => SchoolCalendar::today()->subYears((int) $request->input('age'))->toDateString()]);
        }
    }

    private function assertInScope($user, Student $student): void
    {
        abort_unless($student->school_id === $user->school_id, 403);

        if (! $user->isOrgWide()) {
            abort_unless($student->branch_id === $user->branch_id, 403);
        }
    }

    /**
     * STU-{year}-{6 digits}. The counter is the locked number_sequences row (the same mechanism as receipt numbers), seeded
     * with the highest number already issued, so a gap in the existing numbers (an import, a hand-typed number) can never
     * make the next registration collide with one that exists. Called inside store()'s transaction.
     */
    private function nextStudentIdNumber(int $schoolId, string $enrollmentDate): string
    {
        $year = (int) date('Y', strtotime($enrollmentDate));
        $prefix = "STU-{$year}-";

        $seed = fn () => Student::where('school_id', $schoolId)
            ->where('student_id_number', 'like', "{$prefix}%")
            ->pluck('student_id_number')
            ->filter(fn ($number) => preg_match('/^'.preg_quote($prefix, '/').'\d+$/', $number))
            ->map(fn ($number) => (int) substr($number, strlen($prefix)))
            ->max() ?? 0;

        // skip any number somebody put in by hand or by import after the counter was started
        do {
            $number = $prefix.str_pad((string) \App\Models\NumberSequence::next($schoolId, 'student', $year, $seed), 6, '0', STR_PAD_LEFT);
        } while (Student::where('student_id_number', $number)->exists());

        return $number;
    }
}
