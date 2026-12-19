<?php

namespace App\Support;

use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

/**
 * Moves the older per-child Messages (parent_messages) into Chat, once, so families and staff keep their
 * history in the one place they now use. Each child's thread becomes one-to-one chats between each staff
 * member in it and each of the child's guardians; every message keeps its time and gets the child's name in
 * front ("[Almaz] ...") because one parent-teacher chat now covers all of their children. Photos come along.
 * A class-wide message (one broadcast_id over many children) lands once per chat, not once per child.
 * Everything imported counts as already read. The old rows are left untouched.
 */
class LegacyMessagesImport
{
    public static function run(): int
    {
        if (! DB::getSchemaBuilder()->hasTable('parent_messages')) {
            return 0;
        }
        $copied = 0;
        $studentIds = DB::table('parent_messages')->distinct()->pluck('student_id');

        foreach ($studentIds as $studentId) {
            $student = DB::table('students')->find($studentId);
            if (! $student) {
                continue;
            }
            $messages = DB::table('parent_messages')->where('student_id', $studentId)->orderBy('created_at')->orderBy('id')->get();
            $guardians = DB::table('parent_student')->where('student_id', $studentId)->pluck('parent_id')->map(fn ($id) => (int) $id);
            if ($guardians->isEmpty()) {
                continue;
            }

            $staff = $messages->pluck('sender_id')->map(fn ($id) => (int) $id)->unique()->diff($guardians)->values();
            if ($staff->isEmpty()) {
                // only the family wrote: it was meant for the class teacher (or, with none, the owner)
                $teacher = $messages->pluck('section_id')->filter()->map(fn ($s) => DB::table('sections')->where('id', $s)->value('class_teacher_id'))->filter()->first();
                $staff = collect([$teacher ?: self::owner((int) $student->school_id)])->filter()->map(fn ($id) => (int) $id);
            }

            foreach ($staff as $s) {
                foreach ($guardians as $g) {
                    $mine = $messages->filter(fn ($m) => in_array((int) $m->sender_id, [$s, $g], true));
                    if ($mine->isEmpty()) {
                        continue;
                    }
                    $copied += self::copyInto(self::direct((int) $student->school_id, $s, $g), $mine, (string) $student->first_name);
                }
            }
        }

        return $copied;
    }

    private static function copyInto(int $conversationId, Collection $messages, string $child): int
    {
        $copied = 0;
        foreach ($messages as $m) {
            $marker = 'legacy:'.($m->broadcast_id ?: 'pm'.$m->id);
            if (DB::table('chat_messages')->where('conversation_id', $conversationId)->where('legacy_key', $marker)->exists()) {
                continue;
            }
            $at = $m->created_at;
            DB::table('chat_messages')->insert([
                'conversation_id' => $conversationId, 'user_id' => $m->sender_id, 'kind' => 'text',
                'body' => "[{$child}] ".$m->body, 'legacy_key' => $marker, 'created_at' => $at, 'updated_at' => $at,
            ]);
            $copied++;

            $photos = DB::table('attachments')->where('attachable_type', 'App\\Models\\ParentMessage')->where('attachable_id', $m->id)->get();
            foreach ($photos as $p) {
                if (! Storage::disk('public')->exists($p->path)) {
                    continue;
                }
                $ext = strtolower(pathinfo($p->path, PATHINFO_EXTENSION)) ?: 'jpg';
                $to = "chat/{$conversationId}/".Str::random(40).'.'.$ext;
                Storage::disk('local')->put($to, Storage::disk('public')->get($p->path));
                DB::table('chat_messages')->insert([
                    'conversation_id' => $conversationId, 'user_id' => $m->sender_id, 'kind' => 'image',
                    'file_path' => $to, 'file_name' => basename($p->path), 'file_mime' => $p->mime,
                    'file_size' => Storage::disk('local')->size($to), 'legacy_key' => $marker.':a'.$p->id,
                    'created_at' => $at, 'updated_at' => $at,
                ]);
            }
        }

        $last = DB::table('chat_messages')->where('conversation_id', $conversationId)->orderByDesc('created_at')->first();
        if ($last) {
            DB::table('conversations')->where('id', $conversationId)->update(['last_message_at' => $last->created_at]);
            $max = DB::table('chat_messages')->where('conversation_id', $conversationId)->max('id');
            DB::table('conversation_participants')->where('conversation_id', $conversationId)
                ->where(fn ($q) => $q->whereNull('last_read_message_id')->orWhere('last_read_message_id', '<', $max))
                ->update(['last_read_message_id' => $max]);
        }

        return $copied;
    }

    /** The one-to-one chat between these two people (the same one ChatController::startDirect would use). */
    private static function direct(int $schoolId, int $a, int $b): int
    {
        $existing = DB::table('conversations as c')->where('c.type', 'direct')->where('c.school_id', $schoolId)
            ->whereExists(fn ($q) => $q->from('conversation_participants')->whereColumn('conversation_id', 'c.id')->where('user_id', $a))
            ->whereExists(fn ($q) => $q->from('conversation_participants')->whereColumn('conversation_id', 'c.id')->where('user_id', $b))
            ->value('c.id');
        if ($existing) {
            return (int) $existing;
        }
        $id = DB::table('conversations')->insertGetId(['school_id' => $schoolId, 'type' => 'direct', 'created_by' => $a, 'created_at' => now(), 'updated_at' => now()]);
        DB::table('conversation_participants')->insert([
            ['conversation_id' => $id, 'user_id' => $a, 'is_admin' => false, 'created_at' => now(), 'updated_at' => now()],
            ['conversation_id' => $id, 'user_id' => $b, 'is_admin' => false, 'created_at' => now(), 'updated_at' => now()],
        ]);

        return $id;
    }

    private static function owner(int $schoolId): ?int
    {
        return DB::table('users')->where('users.school_id', $schoolId)
            ->join('model_has_roles as mr', fn ($j) => $j->on('mr.model_id', '=', 'users.id')->where('mr.model_type', 'App\\Models\\User'))
            ->join('roles', 'roles.id', '=', 'mr.role_id')->where('roles.name', 'owner')
            ->orderBy('users.id')->value('users.id');
    }
}
