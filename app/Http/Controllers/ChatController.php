<?php

namespace App\Http\Controllers;

use App\Events\ChatEvent;
use App\Models\AuditLog;
use App\Models\ChatMessage;
use App\Models\Conversation;
use App\Models\ConversationParticipant;
use App\Models\Section;
use App\Models\User;
use App\Support\ChatContacts;
use App\Support\ChatGroups;
use App\Support\RealtimeBroadcast;
use App\Support\UploadLimit;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;
use Symfony\Component\HttpFoundation\BinaryFileResponse;

/**
 * Chat: a list of conversations, one-to-one and group chats, with text, photos, videos, voice notes and files.
 * Who may talk to whom: App\Support\ChatContacts (checked on every start, add and one-to-one send). Files live
 * on the private disk and are only ever served through file() to members of that conversation. The size limit
 * is the owner's (Settings > School details), capped by what the server accepts (UploadLimit).
 *
 * The message rows themselves are the record; the activity history gets the structural events (a group
 * made, people added/removed, a message deleted) rather than one line per message.
 */
class ChatController extends Controller
{
    private const PAGE = 50;

    /** Formats that may be shown inside the page; anything else is downloaded, never rendered. */
    private const INLINE = [
        'image' => ['image/jpeg', 'image/png', 'image/gif', 'image/webp'],
        'video' => ['video/mp4', 'video/webm', 'video/quicktime', 'video/3gpp', 'video/ogg'],
        'audio' => ['audio/webm', 'audio/ogg', 'audio/mpeg', 'audio/mp4', 'audio/aac', 'audio/wav', 'audio/x-wav', 'audio/3gpp', 'audio/amr', 'audio/x-m4a', 'video/webm', 'video/mp4', 'application/ogg'],
    ];

    private const BLOCKED_EXTENSIONS = ['exe', 'bat', 'cmd', 'com', 'msi', 'scr', 'vbs', 'vbe', 'ps1', 'jar', 'js', 'jse', 'wsf', 'hta', 'html', 'htm', 'xhtml', 'svg', 'php', 'phtml', 'sh', 'dll', 'lnk', 'reg'];

    // ------------------------------------------------------------------ pages

    public function index(Request $request): Response
    {
        return $this->page($request, null);
    }

    public function show(Request $request, Conversation $conversation): Response
    {
        abort_unless($conversation->school_id === $request->user()->school_id, 404);

        return $this->page($request, $conversation);
    }

    private function page(Request $request, ?Conversation $active): Response
    {
        $user = $request->user();
        abort_unless($user->school_id, 403);
        // the school's own groups (parents, staff, teachers, each class) follow the records: bring this person's up to date
        ChatGroups::syncUser($user);
        if ($active) {
            $this->member($user, $active);
        }

        return Inertia::render('Chat/Index', [
            'conversations' => $this->listFor($user),
            'active' => $active ? $this->conversationDetail($user, $active) : null,
            'messages' => $active ? $this->messagesPage($user, $active, null, null) : [],
            'maxUploadMb' => UploadLimit::chatMaxMb($user->school),
            'canCreateGroups' => ChatContacts::canCreateGroups($user),
        ]);
    }

    // ------------------------------------------------------------------ JSON for the live page

    public function list(Request $request): JsonResponse
    {
        return response()->json(['conversations' => $this->listFor($request->user())]);
    }

    public function unread(Request $request): JsonResponse
    {
        return response()->json(['count' => self::unreadCount($request->user())]);
    }

    public function messages(Request $request, Conversation $conversation): JsonResponse
    {
        $user = $request->user();
        $this->member($user, $conversation);
        $after = $request->integer('after') ?: null;
        $before = $request->integer('before') ?: null;

        return response()->json([
            'messages' => $this->messagesPage($user, $conversation, $after, $before),
            'others_read_up_to' => $this->othersReadUpTo($user, $conversation),
            // edits/deletes since the client last looked, so the open chat stays exact even without the socket
            'changed' => $request->filled('since')
                ? $conversation->messages()->withTrashed()
                    ->where(fn ($q) => $q->where('updated_at', '>', \Illuminate\Support\Carbon::parse($request->string('since')))->orWhere('deleted_at', '>', \Illuminate\Support\Carbon::parse($request->string('since'))))
                    ->when($after, fn ($q) => $q->where('id', '<=', $after))
                    ->with(['sender:id,name,profile_photo_path', 'replyTo.sender:id,name'])->limit(100)->get()
                    ->map(fn ($m) => $this->presentMessage($m))->values()
                : [],
            'server_time' => now()->toIso8601String(),
        ]);
    }

    public function contacts(Request $request): JsonResponse
    {
        $user = $request->user();

        return response()->json([
            'contacts' => ChatContacts::for($user, (string) $request->string('q')),
            'sections' => $request->boolean('with_sections') ? ChatContacts::sectionsFor($user) : [],
        ]);
    }

    // ------------------------------------------------------------------ starting chats

    public function startDirect(Request $request): RedirectResponse
    {
        $user = $request->user();
        $data = $request->validate(['user_id' => ['required', 'integer', 'exists:users,id']]);
        $other = User::findOrFail($data['user_id']);
        abort_unless(ChatContacts::canContact($user, $other), 403, __('chat.cannot_contact'));

        return redirect()->route('chat.show', $this->directWith($user, $other));
    }

    /**
     * "Message about this child" (student profile, attendance pages): a parent lands in the chat with the
     * child's class teacher; staff in the chat with the child's guardian. Same rule as before
     * (StudentPolicy::sendMessage), only the conversation is now an ordinary chat.
     */
    public function aboutStudent(Request $request, \App\Models\Student $student): RedirectResponse
    {
        $user = $request->user();
        abort_unless($user->isGuardianOf($student) || \Illuminate\Support\Facades\Gate::forUser($user)->allows('sendMessage', $student), 403);

        $candidates = $user->hasRole('parent')
            ? User::whereKey(array_filter([$student->currentEnrollment?->section?->class_teacher_id]))->get()
                ->merge(User::whereKey(ChatContacts::for($user)->pluck('id'))->get())
            : $student->guardians()->orderBy('name')->get();
        $other = $candidates->first(fn (User $u) => ChatContacts::canContact($user, $u));

        return $other ? redirect()->route('chat.show', $this->directWith($user, $other)) : redirect()->route('chat.index');
    }

    /** The class's own group (its homeroom teacher runs it): opened from the class register. */
    public function classGroup(Request $request, Section $section): RedirectResponse
    {
        $user = $request->user();
        abort_unless($section->branch?->school_id === $user->school_id, 404);
        $c = Conversation::where('school_id', $user->school_id)->where('system_key', "class:{$section->id}")->first();
        if (! $c) {
            ChatGroups::syncUser($user);
            $c = Conversation::where('school_id', $user->school_id)->where('system_key', "class:{$section->id}")->first();
        } else {
            ChatGroups::syncConversation($c);
        }
        abort_unless($c && $c->participants()->where('user_id', $user->id)->exists(), 403);

        return redirect()->route('chat.show', $c);
    }

    private function directWith(User $user, User $other): Conversation
    {
        $existing = Conversation::query()->where('type', 'direct')->where('school_id', $user->school_id)
            ->whereHas('participants', fn ($q) => $q->where('user_id', $user->id))
            ->whereHas('participants', fn ($q) => $q->where('user_id', $other->id))
            ->first();

        if (! $existing) {
            $existing = DB::transaction(function () use ($user, $other) {
                $c = Conversation::create(['school_id' => $user->school_id, 'type' => 'direct', 'created_by' => $user->id]);
                $c->participants()->createMany([['user_id' => $user->id], ['user_id' => $other->id]]);

                return $c;
            });
        }

        return $existing;
    }

    public function createGroup(Request $request): RedirectResponse
    {
        $user = $request->user();
        abort_unless(ChatContacts::canCreateGroups($user), 403);
        $data = $request->validate([
            'title' => ['required', 'string', 'max:120'],
            'user_ids' => ['array', 'max:500'],
            'user_ids.*' => ['integer'],
            'section_ids' => ['array', 'max:20'],
            'section_ids.*' => ['integer'],
            'only_admins_post' => ['boolean'],
        ]);

        $ids = $this->resolveMembers($user, $data['user_ids'] ?? [], $data['section_ids'] ?? []);
        if ($ids->isEmpty()) {
            throw ValidationException::withMessages(['user_ids' => __('chat.choose_people')]);
        }

        $c = DB::transaction(function () use ($user, $data, $ids) {
            $c = Conversation::create([
                'school_id' => $user->school_id, 'type' => 'group', 'title' => $data['title'],
                'created_by' => $user->id, 'only_admins_post' => (bool) ($data['only_admins_post'] ?? false),
            ]);
            $c->participants()->create(['user_id' => $user->id, 'is_admin' => true]);
            $c->participants()->createMany($ids->map(fn ($id) => ['user_id' => $id])->all());

            return $c;
        });

        AuditLog::record($user, 'chat.group_created', $c, null, ['title' => $c->title, 'members' => $ids->count() + 1]);
        $this->push($c, 'chat.conversation', ['conversation_id' => $c->id]);

        return redirect()->route('chat.show', $c);
    }

    public function addMembers(Request $request, Conversation $conversation): RedirectResponse
    {
        $user = $request->user();
        $this->groupAdmin($user, $conversation);
        abort_if($conversation->system_key, 422, __('chat.automatic_group'));
        $data = $request->validate([
            'user_ids' => ['array', 'max:500'], 'user_ids.*' => ['integer'],
            'section_ids' => ['array', 'max:20'], 'section_ids.*' => ['integer'],
        ]);
        $already = $conversation->participants()->pluck('user_id');
        $ids = $this->resolveMembers($user, $data['user_ids'] ?? [], $data['section_ids'] ?? [])->diff($already)->values();
        $conversation->participants()->createMany($ids->map(fn ($id) => ['user_id' => $id])->all());

        if ($ids->isNotEmpty()) {
            AuditLog::record($user, 'chat.members_added', $conversation, null, ['added' => $ids->count()]);
            $this->push($conversation, 'chat.conversation', ['conversation_id' => $conversation->id]);
        }

        return back()->with('success', __('chat.members_added', ['count' => $ids->count()]));
    }

    public function removeMember(Request $request, Conversation $conversation, User $member): RedirectResponse
    {
        $user = $request->user();
        if ($member->id !== $user->id) {
            $this->groupAdmin($user, $conversation);
        } else {
            $this->member($user, $conversation);
            abort_unless($conversation->isGroup(), 422);
        }
        abort_if($conversation->system_key, 422, __('chat.automatic_group'));
        $conversation->participants()->where('user_id', $member->id)->delete();
        AuditLog::record($user, $member->id === $user->id ? 'chat.left_group' : 'chat.member_removed', $conversation, null, ['user_id' => $member->id]);

        // a group is never left without someone who can manage it
        if (! $conversation->participants()->where('is_admin', true)->exists()) {
            $conversation->participants()->orderBy('id')->first()?->update(['is_admin' => true]);
        }

        return $member->id === $user->id ? redirect()->route('chat.index') : back();
    }

    public function updateGroup(Request $request, Conversation $conversation): RedirectResponse
    {
        $user = $request->user();
        $this->groupAdmin($user, $conversation);
        // a school group keeps its automatic name; its admins only choose whether members may write
        $data = $conversation->system_key
            ? $request->validate(['only_admins_post' => ['required', 'boolean']])
            : $request->validate(['title' => ['required', 'string', 'max:120'], 'only_admins_post' => ['boolean']]);
        $before = $conversation->only(['title', 'only_admins_post']);
        $conversation->update($data);
        AuditLog::record($user, 'chat.group_updated', $conversation, $before, $conversation->only(['title', 'only_admins_post']));
        $this->push($conversation, 'chat.conversation', ['conversation_id' => $conversation->id]);

        return back();
    }

    // ------------------------------------------------------------------ messages

    public function send(Request $request, Conversation $conversation): JsonResponse
    {
        $user = $request->user();
        abort_unless($conversation->school_id === $user->school_id, 404);
        // a post to a school group reaches exactly who belongs there today
        ChatGroups::syncConversation($conversation);
        $this->member($user, $conversation);
        $this->assertCanPost($user, $conversation);

        $maxMb = UploadLimit::chatMaxMb($user->school);
        $data = $request->validate([
            'body' => ['nullable', 'string', 'max:4000'],
            'file' => ['nullable', 'file', 'max:'.($maxMb * 1024)],
            'voice' => ['boolean'],
            'duration' => ['nullable', 'integer', 'min:0', 'max:36000'],
            'reply_to_id' => ['nullable', 'integer'],
        ], [
            'file.max' => __('chat.file_too_big', ['mb' => $maxMb]),
            'file.uploaded' => __('chat.file_too_big', ['mb' => $maxMb]),
        ]);

        $body = trim((string) ($data['body'] ?? ''));
        $file = $request->file('file');
        if ($body === '' && ! $file) {
            throw ValidationException::withMessages(['body' => __('chat.empty')]);
        }

        $replyTo = null;
        if (! empty($data['reply_to_id'])) {
            $replyTo = $conversation->messages()->withTrashed()->find($data['reply_to_id']);
        }

        $attrs = ['conversation_id' => $conversation->id, 'user_id' => $user->id, 'kind' => 'text', 'body' => $body !== '' ? $body : null, 'reply_to_id' => $replyTo?->id];
        if ($file) {
            $attrs = array_merge($attrs, $this->storeFile($file, $conversation, (bool) ($data['voice'] ?? false)));
            if ($attrs['kind'] === 'audio' && ! empty($data['duration'])) {
                $attrs['duration'] = (int) $data['duration'];
            }
        }

        $message = ChatMessage::create($attrs);
        $conversation->forceFill(['last_message_at' => $message->created_at])->save();
        // sending is reading: everything before my own message is read by me
        $conversation->participants()->where('user_id', $user->id)->update(['last_read_message_id' => $message->id]);

        $message->load(['sender:id,name,profile_photo_path', 'replyTo.sender:id,name']);
        $presented = $this->presentMessage($message);
        $this->push($conversation, 'chat.message', ['conversation_id' => $conversation->id, 'message' => $presented]);

        return response()->json(['message' => $presented]);
    }

    public function edit(Request $request, ChatMessage $message): JsonResponse
    {
        $user = $request->user();
        abort_unless($message->user_id === $user->id && $message->kind === 'text', 403);
        abort_if($message->created_at->lt(now()->subDays(2)), 403, __('chat.too_old_to_edit'));
        $data = $request->validate(['body' => ['required', 'string', 'max:4000']]);
        $message->update(['body' => trim($data['body']), 'edited_at' => now()]);
        $message->load(['sender:id,name,profile_photo_path', 'replyTo.sender:id,name']);
        $presented = $this->presentMessage($message);
        $this->push($message->conversation, 'chat.message', ['conversation_id' => $message->conversation_id, 'message' => $presented]);

        return response()->json(['message' => $presented]);
    }

    public function destroy(Request $request, ChatMessage $message): JsonResponse
    {
        $user = $request->user();
        $conversation = $message->conversation;
        $this->member($user, $conversation);
        abort_if($message->trashed(), 404);
        $mine = $message->user_id === $user->id;
        // your own message; in a private chat either person may remove any message (like WhatsApp/Telegram);
        // in a group, a group admin tidying up
        abort_unless($mine || ! $conversation->isGroup() || $conversation->participantFor($user)?->is_admin, 403);

        $message->purge($user);
        AuditLog::record($user, 'chat.message_deleted', $conversation, null, ['message_id' => $message->id, 'by_sender' => $mine]);
        $message->load(['sender:id,name,profile_photo_path']);
        $presented = $this->presentMessage($message);
        $this->push($conversation, 'chat.message', ['conversation_id' => $conversation->id, 'message' => $presented]);

        return response()->json(['message' => $presented]);
    }

    public function read(Request $request, Conversation $conversation): JsonResponse
    {
        $user = $request->user();
        $me = $this->member($user, $conversation);
        $upTo = min((int) $request->integer('up_to'), (int) $conversation->messages()->withTrashed()->max('id'));
        if ($upTo > (int) $me->last_read_message_id) {
            $me->update(['last_read_message_id' => $upTo]);
            $this->push($conversation, 'chat.read', ['conversation_id' => $conversation->id, 'user_id' => $user->id, 'up_to' => $upTo]);
        }

        return response()->json(['ok' => true, 'unread' => self::unreadCount($user)]);
    }

    public function file(Request $request, ChatMessage $message): BinaryFileResponse
    {
        $this->member($request->user(), $message->conversation);
        abort_if($message->trashed() || ! $message->file_path || ! Storage::disk('local')->exists($message->file_path), 404);

        $path = Storage::disk('local')->path($message->file_path);
        $headers = ['X-Content-Type-Options' => 'nosniff', 'Content-Security-Policy' => "default-src 'none'; sandbox", 'Cache-Control' => 'private, max-age=86400'];
        $inline = in_array($message->kind, ['image', 'video', 'audio'], true) && ! $request->boolean('download');

        if ($inline) {
            return response()->file($path, $headers + ['Content-Type' => $message->file_mime]);
        }

        return response()->download($path, $message->file_name ?: 'file', $headers);
    }

    // ------------------------------------------------------------------ helpers

    public static function unreadCount(User $user): int
    {
        return (int) DB::table('chat_messages as m')
            ->join('conversation_participants as p', 'p.conversation_id', '=', 'm.conversation_id')
            ->where('p.user_id', $user->id)
            ->where('m.user_id', '!=', $user->id)
            ->whereNull('m.deleted_at')
            ->whereRaw('m.id > COALESCE(p.last_read_message_id, 0)')
            ->count();
    }

    private function member(User $user, Conversation $conversation): ConversationParticipant
    {
        abort_unless($conversation->school_id === $user->school_id, 404);
        $me = $conversation->participants()->where('user_id', $user->id)->first();
        abort_unless($me, 403);

        return $me;
    }

    private function groupAdmin(User $user, Conversation $conversation): void
    {
        $me = $this->member($user, $conversation);
        abort_unless($conversation->isGroup() && $me->is_admin, 403);
    }

    private function assertCanPost(User $user, Conversation $conversation): void
    {
        abort_unless($conversation->canPost($user), 403, __('chat.only_admins_post'));
        if (! $conversation->isGroup()) {
            $other = $conversation->users()->whereKeyNot($user->id)->first();
            // the people you may talk to can change (a new class teacher, an account switched off): the
            // conversation stays readable, but only the current rule decides who can write into it
            abort_unless($other && ChatContacts::canContact($user, $other), 403, __('chat.cannot_contact'));
        }
    }

    /** People to add: individually chosen contacts, plus every parent of the chosen classes. All must pass canContact. */
    private function resolveMembers(User $user, array $userIds, array $sectionIds)
    {
        $ids = collect($userIds)->map(fn ($id) => (int) $id);
        if ($sectionIds) {
            $allowedSections = ChatContacts::sectionsFor($user)->pluck('id');
            $sections = Section::whereKey(collect($sectionIds)->intersect($allowedSections))->get();
            foreach ($sections as $section) {
                $parentIds = DB::table('parent_student')
                    ->join('enrollments', 'enrollments.student_id', '=', 'parent_student.student_id')
                    ->where('enrollments.section_id', $section->id)->where('enrollments.status', 'active')
                    ->pluck('parent_student.parent_id');
                $ids = $ids->merge($parentIds);
            }
        }
        $ids = $ids->unique()->reject(fn ($id) => $id === $user->id)->values();

        return User::whereKey($ids)->get()->filter(fn (User $u) => ChatContacts::canContact($user, $u))->pluck('id')->values();
    }

    /** @return array<string,mixed> */
    private function storeFile(UploadedFile $file, Conversation $conversation, bool $voice): array
    {
        $original = $file->getClientOriginalName() ?: 'file';
        $ext = strtolower(pathinfo($original, PATHINFO_EXTENSION));
        if (in_array($ext, self::BLOCKED_EXTENSIONS, true)) {
            throw ValidationException::withMessages(['file' => __('chat.file_type_blocked')]);
        }
        $mime = (new \finfo(FILEINFO_MIME_TYPE))->file($file->getRealPath()) ?: 'application/octet-stream';

        $kind = 'file';
        if ($voice && in_array($mime, self::INLINE['audio'], true)) {
            $kind = 'audio';
        } elseif (in_array($mime, self::INLINE['image'], true)) {
            $kind = 'image';
        } elseif (in_array($mime, self::INLINE['video'], true)) {
            $kind = 'video';
        } elseif (str_starts_with($mime, 'audio/') && in_array($mime, self::INLINE['audio'], true)) {
            $kind = 'audio';
        }

        $safeExt = preg_match('/^[a-z0-9]{1,8}$/', $ext) ? $ext : 'bin';
        $path = $file->storeAs("chat/{$conversation->id}", \Illuminate\Support\Str::random(40).'.'.$safeExt, 'local');

        return [
            'kind' => $kind,
            'file_path' => $path,
            'file_name' => mb_substr(preg_replace('/[\x00-\x1F\\\\\/]+/u', '_', basename($original)), 0, 180),
            'file_mime' => $mime,
            'file_size' => $file->getSize(),
        ];
    }

    private function othersReadUpTo(User $user, Conversation $conversation): int
    {
        return (int) $conversation->participants()->where('user_id', '!=', $user->id)->max('last_read_message_id');
    }

    private function messagesPage(User $user, Conversation $conversation, ?int $after, ?int $before): array
    {
        $q = $conversation->messages()->withTrashed()->with(['sender:id,name,profile_photo_path', 'replyTo.sender:id,name']);
        if ($after) {
            return $q->where('id', '>', $after)->orderBy('id')->limit(200)->get()->map(fn ($m) => $this->presentMessage($m))->all();
        }
        if ($before) {
            $q->where('id', '<', $before);
        }

        return $q->orderByDesc('id')->limit(self::PAGE)->get()->reverse()->values()->map(fn ($m) => $this->presentMessage($m))->all();
    }

    /** @return array<string,mixed> */
    private function presentMessage(ChatMessage $m): array
    {
        $deleted = $m->trashed();
        $reply = $m->reply_to_id && $m->relationLoaded('replyTo') ? $m->replyTo : null;

        return [
            'id' => $m->id,
            'kind' => $m->kind,
            'body' => $deleted ? null : $m->body,
            'deleted' => $deleted,
            'deleted_by' => $deleted ? $m->deleted_by_id : null,
            'edited' => (bool) $m->edited_at,
            'at' => $m->created_at->toIso8601String(),
            'sender' => $m->sender ? ['id' => $m->sender->id, 'name' => $m->sender->name, 'photo' => $m->sender->profile_photo_url] : null,
            'reply' => $reply ? [
                'id' => $reply->id,
                'sender' => $reply->sender?->name,
                'kind' => $reply->kind,
                'body' => $reply->trashed() ? null : \Illuminate\Support\Str::limit((string) $reply->body, 90),
                'file_name' => $reply->trashed() ? null : $reply->file_name,
            ] : null,
            'file' => ! $deleted && $m->file_path ? [
                'url' => route('chat.file', $m),
                'download' => route('chat.file', ['message' => $m, 'download' => 1]),
                'name' => $m->file_name,
                'size' => $m->file_size,
                'mime' => $m->file_mime,
                'duration' => $m->duration,
            ] : null,
        ];
    }

    /** @return array<int, array<string,mixed>> */
    private function listFor(User $user): array
    {
        $conversations = Conversation::query()->for($user)->where('school_id', $user->school_id)
            ->withCount('participants')
            ->withMax(['participants as others_read' => fn ($q) => $q->where('user_id', '!=', $user->id)], 'last_read_message_id')
            ->orderByDesc(DB::raw('COALESCE(last_message_at, created_at)'))
            ->limit(300)->get();
        // only one-to-one chats need the other person; a school group can have hundreds of members
        $conversations->where('type', 'direct')->load('participants.user:id,name,profile_photo_path,title,status');
        if ($conversations->isEmpty()) {
            return [];
        }

        $ids = $conversations->pluck('id');
        $lastIds = ChatMessage::withTrashed()->whereIn('conversation_id', $ids)->groupBy('conversation_id')->selectRaw('MAX(id) as id')->pluck('id');
        $last = ChatMessage::withTrashed()->whereKey($lastIds)->with('sender:id,name')->get()->keyBy('conversation_id');

        $unread = DB::table('chat_messages as m')
            ->join('conversation_participants as p', 'p.conversation_id', '=', 'm.conversation_id')
            ->where('p.user_id', $user->id)->where('m.user_id', '!=', $user->id)->whereNull('m.deleted_at')
            ->whereIn('m.conversation_id', $ids)
            ->whereRaw('m.id > COALESCE(p.last_read_message_id, 0)')
            ->groupBy('m.conversation_id')->selectRaw('m.conversation_id, COUNT(*) as c')->pluck('c', 'conversation_id');

        return $conversations->map(function (Conversation $c) use ($user, $last, $unread) {
            $head = $this->head($user, $c);
            $m = $last->get($c->id);
            $othersRead = (int) $c->others_read;

            return $head + [
                'unread' => (int) ($unread[$c->id] ?? 0),
                'sort' => ($c->last_message_at ?? $c->created_at)->toIso8601String(),
                'last' => $m ? [
                    'id' => $m->id,
                    'kind' => $m->kind,
                    'body' => $m->trashed() ? null : \Illuminate\Support\Str::limit((string) ($m->body ?? ''), 80),
                    'file_name' => $m->trashed() ? null : $m->file_name,
                    'deleted' => $m->trashed(),
                    'mine' => $m->user_id === $user->id,
                    'sender' => $m->sender?->name,
                    'read' => $m->user_id === $user->id && $othersRead >= $m->id,
                    'at' => $m->created_at->toIso8601String(),
                ] : null,
            ];
        })->values()->all();
    }

    /** Name, picture and one line under the name, as this user sees the conversation. */
    private function head(User $user, Conversation $c): array
    {
        if ($c->isGroup()) {
            $count = $c->participants_count ?? $c->participants()->count();

            return [
                'id' => $c->id, 'type' => 'group', 'name' => $c->system_key ? ChatGroups::title($c) : $c->title, 'photo' => null,
                'subtitle' => trans_choice($c->only_admins_post ? 'chat.subscribers_count' : 'chat.members_count', $count, ['count' => $count]),
                'user_id' => null,
                'system' => $c->system_key ? ChatGroups::parse($c->system_key)[0] : null,
                'channel' => (bool) $c->only_admins_post,
            ];
        }
        $c->loadMissing('participants.user:id,name,profile_photo_path,title,status');
        $other = $c->participants->firstWhere('user_id', '!=', $user->id)?->user;

        return [
            'id' => $c->id, 'type' => 'direct', 'name' => $other?->name ?? __('chat.deleted_account'), 'photo' => $other?->profile_photo_url,
            'subtitle' => $other?->title ?: '', 'user_id' => $other?->id,
        ];
    }

    private function conversationDetail(User $user, Conversation $c): array
    {
        $c->loadMissing('participants.user:id,name,profile_photo_path,title,status');
        $me = $c->participantFor($user);
        $canPost = $c->canPost($user);
        if ($canPost && ! $c->isGroup()) {
            $other = $c->participants->firstWhere('user_id', '!=', $user->id)?->user;
            $canPost = $other && ChatContacts::canContact($user, User::find($other->id));
        }

        return $this->head($user, $c) + [
            'is_admin' => (bool) $me?->is_admin,
            'only_admins_post' => $c->only_admins_post,
            'can_post' => $canPost,
            'last_read' => (int) $me?->last_read_message_id,
            'others_read_up_to' => $this->othersReadUpTo($user, $c),
            'members' => $c->isGroup() ? $this->visibleMembers($user, $c) : [],
            'ask' => ! $canPost && $c->system_key ? $this->whoToAsk($user, $c) : null,
        ];
    }

    /** In a channel you can only read: offer a private chat with the person who runs it (the class teacher, the office). */
    private function whoToAsk(User $user, Conversation $c): ?array
    {
        $admin = User::whereKey($c->participants->where('is_admin', true)->pluck('user_id'))->orderBy('name')->get()
            ->first(fn (User $a) => ChatContacts::canContact($user, $a));

        return $admin ? ['id' => $admin->id, 'name' => $admin->name] : null;
    }

    /** A parent sees the school's people in a group, never the other families (their names and faces stay private). */
    private function visibleMembers(User $user, Conversation $c)
    {
        $participants = $c->participants;
        if (ChatContacts::isParent($user)) {
            $parentIds = User::role('parent')->whereIn('id', $participants->pluck('user_id'))->pluck('id')->flip();
            $participants = $participants->filter(fn ($p) => $p->user_id === $user->id || ! $parentIds->has($p->user_id));
        }

        // full accounts (the list itself loads only names and photos) for the chat rule's school/status/role checks
        $people = User::whereKey($participants->pluck('user_id'))->with('roles')->get()->keyBy('id');

        return $participants->map(fn ($p) => [
            'id' => $p->user_id,
            'name' => $p->user?->name,
            'photo' => $p->user?->profile_photo_url,
            'is_admin' => $p->is_admin,
            // tap a member to message them privately, wherever the chat rule allows it
            'can_message' => $p->user_id !== $user->id && $people->has($p->user_id) && ChatContacts::canContact($user, $people[$p->user_id]),
        ])->sortBy([['is_admin', 'desc'], ['name', 'asc']])->values();
    }

    /** Live update to everyone in the conversation; never lets a down socket server break the action itself. */
    private function push(Conversation $c, string $event, array $payload): void
    {
        if (RealtimeBroadcast::isDown()) {
            return;
        }
        try {
            event(new ChatEvent($c->participants()->pluck('user_id')->all(), $event, $payload));
        } catch (\Throwable $e) {
            RealtimeBroadcast::markDown();
            Log::warning('Real-time chat push failed; the message itself was saved.', ['conversation_id' => $c->id, 'error' => $e->getMessage()]);
        }
    }
}
