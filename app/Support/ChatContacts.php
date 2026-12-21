<?php

namespace App\Support;

use App\Models\Section;
use App\Models\Student;
use App\Models\User;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Gate;

/**
 * THE rule for who may chat with whom. Every chat action (starting a chat, adding someone to a group,
 * sending into a one-to-one chat) asks canContact(); the "new chat" list is built from the same rule.
 *
 *  - staff <-> staff: anyone on the staff of the same school -- teachers with teachers, owners with
 *    owners, any branch with any other (colleagues on another campus are listed with their branch's name);
 *  - staff <-> parent: any staff member holding `parent-messages` (the owner decides who, per account) with
 *    any parent of the school. The "new chat" list starts with the families they look after (their class,
 *    their branch) and finds every other parent of the school by search;
 *  - parent <-> parent: never (families' contact details are not shared with each other);
 *  - students and inactive accounts: never.
 */
class ChatContacts
{
    public static function isParent(User $u): bool
    {
        return $u->hasRole('parent');
    }

    public static function isStaff(User $u): bool
    {
        return ! $u->hasRole('parent') && ! $u->hasRole('student');
    }

    /** Staff who may start groups (and add whole classes of parents). Auditors only look. */
    public static function canCreateGroups(User $u): bool
    {
        return self::isStaff($u) && ! $u->hasRole('auditor');
    }

    public static function canContact(User $a, User $b): bool
    {
        if ($a->id === $b->id || $a->school_id === null || $a->school_id !== $b->school_id) {
            return false;
        }
        if (($a->status ?? 'active') !== 'active' || ($b->status ?? 'active') !== 'active') {
            return false;
        }

        if (self::isStaff($a) && self::isStaff($b)) {
            return true; // same school and both active: checked above
        }
        if (self::isStaff($a) && self::isParent($b)) {
            return self::staffCanReachParent($a, $b);
        }
        if (self::isParent($a) && self::isStaff($b)) {
            return self::staffCanReachParent($b, $a);
        }

        return false;
    }

    public static function staffCanReachParent(User $staff, User $parent): bool
    {
        // same school and both active are already checked by canContact()
        return $staff->can('parent-messages');
    }

    /**
     * The people this user may start a chat with, for the "new chat" list: each with a short line saying
     * who they are to this user ("Class teacher of Almaz", "Parent of Abel"). Searchable by name or phone.
     *
     * @return Collection<int, array{id:int,name:string,photo:?string,subtitle:string,group:string}>
     */
    public static function for(User $user, string $search = '', int $limit = 80): Collection
    {
        $search = trim($search);
        $people = collect();

        if (self::isParent($user)) {
            $children = $user->children()->with('currentEnrollment.section')->get();
            $staff = self::staffQuery($user, $search)
                ->where(fn ($q) => $q->whereNull('branch_id')->orWhereIn('branch_id', $children->pluck('branch_id')->unique()))
                ->limit(300)->get();

            foreach ($staff as $s) {
                $reach = $children->filter(fn (Student $c) => Gate::forUser($s)->allows('sendMessage', $c));
                if ($reach->isEmpty()) {
                    continue;
                }
                $homeroomOf = $reach->filter(fn (Student $c) => $c->currentEnrollment?->section?->class_teacher_id === $s->id);
                $subtitle = $homeroomOf->isNotEmpty()
                    ? __('chat.class_teacher_of', ['names' => $homeroomOf->map->first_name->join(', ')])
                    : ($s->title ?: __('chat.school_staff'));
                $people->push(self::row($s, $subtitle, $homeroomOf->isNotEmpty() ? 'teachers' : 'staff'));
            }

            // typing a name finds anyone on the staff who talks with families, not only their children's own
            if ($search !== '') {
                $listed = $people->pluck('id')->flip();
                $more = self::staffQuery($user, $search)->with('branch:id,name')->limit($limit)->get()
                    ->filter(fn (User $s) => ! $listed->has($s->id) && $s->can('parent-messages'));
                foreach ($more as $s) {
                    $people->push(self::row($s, $s->title ?: self::roleLabel($s), 'staff'));
                }
            }

            return $people->sortBy([['group', 'desc'], ['name', 'asc']])->values()->take($limit);
        }

        if (! self::isStaff($user)) {
            return $people;
        }

        // colleagues: the whole staff of the school, own branch first; someone on another campus says which
        $colleagues = self::staffQuery($user, $search)->with('branch:id,name')->limit($limit)->get()
            ->sortBy(fn (User $c) => $c->branch_id === null || $c->branch_id === $user->branch_id ? 0 : 1)->values();
        foreach ($colleagues as $c) {
            $who = $c->title ?: self::roleLabel($c);
            $elsewhere = $c->branch_id !== null && $user->branch_id !== null && $c->branch_id !== $user->branch_id;
            $people->push(self::row($c, $elsewhere && $c->branch ? "{$who} · {$c->branch->name}" : $who, 'staff'));
        }

        // families this person may message
        if ($user->can('parent-messages')) {
            $students = self::reachableStudents($user)->with('guardians', 'currentEnrollment.section.grade')->get(['students.id', 'students.first_name', 'students.branch_id', 'students.school_id']);
            $childrenOf = [];
            foreach ($students as $st) {
                foreach ($st->guardians as $p) {
                    $childrenOf[$p->id][] = self::childLabel($st);
                }
            }
            if ($childrenOf) {
                $parents = User::query()->whereKey(array_keys($childrenOf))
                    ->where('school_id', $user->school_id)->where('status', 'active')
                    ->when($search !== '', fn ($q) => $q->where(fn ($w) => $w->where('name', 'like', "%{$search}%")->orWhere('phone', 'like', "%{$search}%")))
                    ->orderBy('name')->limit($limit)->get();
                foreach ($parents as $p) {
                    $people->push(self::row($p, __('chat.parent_of', ['names' => collect($childrenOf[$p->id])->unique()->join(', ')]), 'parents'));
                }
            }

            // typing a name or phone finds every parent of the school, not only the families this person looks after
            if ($search !== '') {
                $listed = $people->pluck('id')->flip();
                $more = User::role('parent')->where('school_id', $user->school_id)->where('status', 'active')
                    ->where(fn ($w) => $w->where('name', 'like', "%{$search}%")->orWhere('phone', 'like', "%{$search}%")
                        ->orWhereHas('children', fn ($c) => $c->where('first_name', 'like', "%{$search}%")))
                    ->with('children.currentEnrollment.section.grade')
                    ->orderBy('name')->limit($limit)->get()
                    ->reject(fn (User $p) => $listed->has($p->id));
                foreach ($more as $p) {
                    $names = $p->children->map(fn (Student $c) => self::childLabel($c))->unique()->join(', ');
                    $people->push(self::row($p, $names !== '' ? __('chat.parent_of', ['names' => $names]) : __('chat.role_parent'), 'parents'));
                }
            }
        }

        return $people->values();
    }

    /** Students whose guardians this staff member may message (StudentPolicy::sendMessage, as a query). */
    public static function reachableStudents(User $user)
    {
        $q = Student::query()->where('students.school_id', $user->school_id)->where('students.status', 'active');
        if ($user->hasRole('teacher')) {
            $sectionIds = Section::where('class_teacher_id', $user->id)->pluck('id');

            return $q->whereHas('currentEnrollment', fn ($e) => $e->whereIn('section_id', $sectionIds));
        }
        if (! $user->isOrgWide()) {
            $q->where('students.branch_id', $user->branch_id);
        }

        return $q;
    }

    /** Classes whose parents this person can add to a group in one tap. */
    public static function sectionsFor(User $user): Collection
    {
        if (! self::canCreateGroups($user) || ! $user->can('parent-messages')) {
            return collect();
        }
        $q = Section::query()->with('grade:id,name')
            ->whereHas('branch', fn ($b) => $b->where('school_id', $user->school_id))
            ->whereHas('academicYear', fn ($y) => $y->where('is_current', true));
        if ($user->hasRole('teacher')) {
            $q->where('class_teacher_id', $user->id);
        } elseif (! $user->isOrgWide()) {
            $q->where('branch_id', $user->branch_id);
        }

        return $q->get()->map(fn (Section $s) => ['id' => $s->id, 'name' => trim(($s->grade?->name ?? '').' '.$s->name)])->sortBy('name')->values();
    }

    private static function staffQuery(User $user, string $search)
    {
        return User::query()
            ->where('school_id', $user->school_id)
            ->where('status', 'active')
            ->whereKeyNot($user->id)
            ->whereDoesntHave('roles', fn ($r) => $r->whereIn('name', ['parent', 'student']))
            ->when($search !== '', fn ($q) => $q->where(fn ($w) => $w->where('name', 'like', "%{$search}%")->orWhere('phone', 'like', "%{$search}%")
                ->orWhere('title', 'like', "%{$search}%")->orWhereHas('roles', fn ($r) => $r->where('name', 'like', '%'.str_replace(' ', '_', $search).'%'))))
            ->orderBy('name');
    }

    /** "Abenezer (Grade 5 A)": the class tells apart families whose names are the same. */
    private static function childLabel(Student $child): string
    {
        $section = $child->currentEnrollment?->section;

        return $section ? "{$child->first_name} (".trim(($section->grade?->name ?? '').' '.$section->name).')' : $child->first_name;
    }

    private static function roleLabel(User $u): string
    {
        $role = $u->getRoleNames()->first();

        return $role ? __('chat.role_'.$role) : __('chat.school_staff');
    }

    private static function row(User $u, string $subtitle, string $group): array
    {
        return ['id' => $u->id, 'name' => $u->name, 'photo' => $u->profile_photo_url, 'subtitle' => $subtitle, 'group' => $group];
    }
}
