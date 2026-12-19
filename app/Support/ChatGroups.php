<?php

namespace App\Support;

use App\Models\Branch;
use App\Models\Conversation;
use App\Models\Section;
use App\Models\User;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * The school's own groups, kept in step with the school's records so nobody has to manage them:
 *
 *  - parents:{branch}  every parent with a child in that branch. A channel: only the school posts (the owner
 *                      and branch admins who may publish announcements). This replaces Announcements.
 *  - staff:{branch}    every staff member of that branch (and the org-wide ones). Everyone can write.
 *  - teachers:{branch} the branch's teachers, with the managers as admins. Everyone can write.
 *  - class:{section}   the parents of one class (current year) with its homeroom teacher as admin. Starts as
 *                      a channel so families' names stay private; the teacher may open it for replies.
 *
 * Nobody is added or removed by hand: membership is recomputed for one person when they open Chat
 * (syncUser) and for a whole group just before anything is posted into it (syncConversation), so a post
 * always reaches exactly the people it is meant for.
 */
class ChatGroups
{
    public const TYPES = ['parents', 'staff', 'teachers', 'class'];

    /** Groups whose admins start as the only writers. */
    private const CHANNELS = ['parents', 'class'];

    // ------------------------------------------------------------------ who belongs

    /** Everyone who belongs in this group, as a user query (safe to narrow further, e.g. ->whereKey()). */
    public static function members(int $schoolId, string $key): Builder
    {
        [$type, $id] = self::parse($key);

        $base = match ($type) {
            'parents' => self::parentsOfBranch($schoolId, $id),
            'staff' => self::staff($schoolId)->where(fn ($q) => $q->whereNull('branch_id')->orWhere('branch_id', $id)),
            'teachers' => self::staff($schoolId)->where('branch_id', $id)->whereHas('roles', fn ($r) => $r->where('name', 'teacher')),
            'class' => self::parentsOfSection($schoolId, $id),
            default => User::query()->whereRaw('1 = 0'),
        };
        $admins = self::admins($schoolId, $key);

        return User::query()->where(fn ($q) => $q
            ->whereIn('users.id', $base->select('users.id'))
            ->orWhereIn('users.id', $admins->select('users.id')));
    }

    /** Who runs the group (and, in a channel, who may post). */
    public static function admins(int $schoolId, string $key): Builder
    {
        [$type, $id] = self::parse($key);

        if ($type === 'class') {
            $section = Section::find($id);
            if ($section?->class_teacher_id) {
                return self::staff($schoolId)->whereKey($section->class_teacher_id);
            }
            $id = (int) $section?->branch_id;   // no homeroom teacher yet: the branch's managers look after it
        }

        return self::managers($schoolId, $id);
    }

    /** Every group key this person belongs to right now. */
    public static function keysFor(User $user): array
    {
        if (! $user->school_id) {
            return [];
        }
        $keys = [];
        foreach (self::candidateKeys($user) as $key) {
            if (self::members($user->school_id, $key)->whereKey($user->id)->exists()) {
                $keys[] = $key;
            }
        }

        return $keys;
    }

    // ------------------------------------------------------------------ keeping groups up to date

    /** Puts this person into the groups they belong in (creating a group the first time) and takes them out of the rest. */
    public static function syncUser(User $user): void
    {
        if (! $user->school_id) {
            return;
        }
        $keys = self::keysFor($user);

        foreach ($keys as $key) {
            $c = Conversation::where('school_id', $user->school_id)->where('system_key', $key)->first();
            if (! $c) {
                self::syncConversation(self::create($user->school_id, $key));

                continue;
            }
            $isAdmin = self::admins($user->school_id, $key)->whereKey($user->id)->exists();
            $p = $c->participants()->where('user_id', $user->id)->first();
            if (! $p) {
                $c->participants()->create(['user_id' => $user->id, 'is_admin' => $isAdmin, 'last_read_message_id' => self::startFrom($c)]);
            } elseif ($p->is_admin !== $isAdmin) {
                $p->update(['is_admin' => $isAdmin]);
            }
        }

        // no longer belongs (a child moved class, someone changed branch): out of those groups
        $stale = Conversation::where('school_id', $user->school_id)->whereNotNull('system_key')
            ->whereNotIn('system_key', $keys ?: ['-'])
            ->whereHas('participants', fn ($q) => $q->where('user_id', $user->id))->pluck('id');
        if ($stale->isNotEmpty()) {
            DB::table('conversation_participants')->whereIn('conversation_id', $stale)->where('user_id', $user->id)->delete();
        }
    }

    /** Makes the group's member list exactly what the school's records say. */
    public static function syncConversation(Conversation $c): void
    {
        if (! $c->system_key) {
            return;
        }
        $want = self::members($c->school_id, $c->system_key)->pluck('users.id')->map(fn ($id) => (int) $id)->unique();
        $admins = self::admins($c->school_id, $c->system_key)->pluck('users.id')->map(fn ($id) => (int) $id)->flip();
        $have = $c->participants()->get()->keyBy('user_id');

        $gone = $have->keys()->diff($want);
        if ($gone->isNotEmpty()) {
            $c->participants()->whereIn('user_id', $gone)->delete();
        }

        $start = self::startFrom($c);
        $new = $want->diff($have->keys())->map(fn ($id) => [
            'conversation_id' => $c->id, 'user_id' => $id, 'is_admin' => $admins->has($id),
            'last_read_message_id' => $start, 'created_at' => now(), 'updated_at' => now(),
        ])->values();
        foreach ($new->chunk(500) as $chunk) {
            DB::table('conversation_participants')->insertOrIgnore($chunk->all());
        }

        foreach ($have as $uid => $p) {
            if ($want->contains($uid) && $p->is_admin !== $admins->has($uid)) {
                $p->update(['is_admin' => $admins->has($uid)]);
            }
        }
    }

    /** Fills in every group of a school (used by the scheduled job; Chat itself syncs lazily). */
    public static function syncSchool(int $schoolId): void
    {
        foreach (self::allKeys($schoolId) as $key) {
            $c = Conversation::where('school_id', $schoolId)->where('system_key', $key)->first() ?? self::create($schoolId, $key);
            self::syncConversation($c);
        }
    }

    // ------------------------------------------------------------------ names

    /** The group's name in the reader's language, e.g. "Parents", "Grade 5 A — parents". */
    public static function title(Conversation $c): string
    {
        [$type, $id] = self::parse($c->system_key);
        static $multiBranch = [];
        $multiBranch[$c->school_id] ??= Branch::where('school_id', $c->school_id)->count() > 1;

        if ($type === 'class') {
            $s = Section::with('grade:id,name')->find($id);

            return __('chat.group_class', ['class' => trim(($s?->grade?->name ?? '').' '.($s?->name ?? ''))]);
        }

        $name = __('chat.group_'.$type);
        if ($multiBranch[$c->school_id]) {
            $name .= ' · '.(Branch::find($id)?->name ?? '');
        }

        return $name;
    }

    public static function isChannelType(?string $key): bool
    {
        return $key !== null && in_array(self::parse($key)[0], self::CHANNELS, true);
    }

    /** Parents of a group never see the other families in its member list. */
    public static function hidesParents(?string $key): bool
    {
        return $key !== null && in_array(self::parse($key)[0], ['parents', 'class'], true);
    }

    // ------------------------------------------------------------------ internals

    public static function parse(?string $key): array
    {
        [$type, $id] = array_pad(explode(':', (string) $key, 2), 2, 0);

        return [$type, (int) $id];
    }

    private static function create(int $schoolId, string $key): Conversation
    {
        $c = Conversation::firstOrCreate(['school_id' => $schoolId, 'system_key' => $key], [
            'type' => 'group', 'title' => $key, 'created_by' => null,
            'only_admins_post' => self::isChannelType($key),
        ]);
        $c->forceFill(['title' => mb_substr(self::title($c), 0, 120)])->save();

        return $c;
    }

    /** Someone joining a group with a long history starts with it read, rather than hundreds of unread posts. */
    private static function startFrom(Conversation $c): ?int
    {
        return $c->messages()->withTrashed()->max('id');
    }

    private static function staff(int $schoolId): Builder
    {
        return User::query()->where('users.school_id', $schoolId)->where('users.status', 'active')
            ->whereDoesntHave('roles', fn ($r) => $r->whereIn('name', ['parent', 'student']));
    }

    /** Owner and org-wide managers, plus that branch's admins: whoever may publish announcements there. */
    private static function managers(int $schoolId, int $branchId): Builder
    {
        return self::staff($schoolId)->permission('manage-announcements')
            ->where(fn ($q) => $q->whereNull('branch_id')->orWhere('branch_id', $branchId));
    }

    private static function parents(int $schoolId): Builder
    {
        return User::query()->where('users.school_id', $schoolId)->where('users.status', 'active')
            ->whereHas('roles', fn ($r) => $r->where('name', 'parent'));
    }

    private static function parentsOfBranch(int $schoolId, int $branchId): Builder
    {
        return self::parents($schoolId)->whereHas('children', fn ($s) => $s->where('students.branch_id', $branchId)
            ->whereIn('students.status', \App\Models\Student::ENROLLED_STATUSES));
    }

    private static function parentsOfSection(int $schoolId, int $sectionId): Builder
    {
        return self::parents($schoolId)->whereHas('children', fn ($s) => $s
            ->whereIn('students.status', \App\Models\Student::ENROLLED_STATUSES)
            ->whereHas('enrollments', fn ($e) => $e->where('enrollments.section_id', $sectionId)->where('enrollments.status', 'active')));
    }

    private static function currentSections(int $schoolId): Builder
    {
        return Section::query()->whereHas('branch', fn ($b) => $b->where('school_id', $schoolId))
            ->whereHas('academicYear', fn ($y) => $y->where('is_current', true));
    }

    /** Groups worth checking for this person (then members() decides). */
    private static function candidateKeys(User $user): array
    {
        $schoolId = $user->school_id;
        if ($user->hasRole('student')) {
            return [];
        }

        if ($user->hasRole('parent')) {
            $children = $user->children()->with('currentEnrollment')->get();
            $keys = $children->pluck('branch_id')->filter()->unique()->map(fn ($b) => "parents:{$b}");
            $sections = $children->map(fn ($c) => $c->currentEnrollment?->section_id)->filter()->unique();

            return $keys->merge($sections->map(fn ($s) => "class:{$s}"))->values()->all();
        }

        $branches = $user->isOrgWide()
            ? Branch::where('school_id', $schoolId)->pluck('id')
            : collect([$user->branch_id]);
        $keys = [];
        foreach ($branches as $b) {
            array_push($keys, "staff:{$b}", "teachers:{$b}", "parents:{$b}");
        }

        $sections = self::currentSections($schoolId)
            ->where(fn ($q) => $q->where('class_teacher_id', $user->id)
                ->orWhere(fn ($w) => $w->whereNull('class_teacher_id')->whereIn('branch_id', $branches)))
            ->pluck('id');
        foreach ($sections as $s) {
            $keys[] = "class:{$s}";
        }

        return $keys;
    }

    private static function allKeys(int $schoolId): Collection
    {
        $keys = collect();
        foreach (Branch::where('school_id', $schoolId)->pluck('id') as $b) {
            $keys->push("parents:{$b}", "staff:{$b}", "teachers:{$b}");
        }
        foreach (self::currentSections($schoolId)->pluck('id') as $s) {
            $keys->push("class:{$s}");
        }

        return $keys;
    }
}
