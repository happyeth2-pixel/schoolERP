<?php

namespace Tests\Feature;

use App\Models\Conversation;
use App\Models\Enrollment;
use App\Models\Section;
use App\Models\User;
use App\Support\ChatGroups;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\BuildsSchool;
use Tests\TestCase;

/** The school's own chat groups (they replace Announcements and Complaints): who is in them, who may post, and that nobody manages them by hand. */
class ChatGroupsTest extends TestCase
{
    use BuildsSchool;
    use RefreshDatabase;

    private User $teacher;   // homeroom teacher of section A
    private User $parentA;
    private User $parentB;

    protected function setUp(): void
    {
        parent::setUp();
        $this->buildSchool();
        $this->teacher = $this->makeUser('teacher', $this->branchA->id);
        $this->sectionA->update(['class_teacher_id' => $this->teacher->id]);
        $this->parentA = $this->makeParent($this->studentA);
        $this->parentB = $this->makeParent($this->studentB);
    }

    private function group(string $key): Conversation
    {
        return Conversation::where('school_id', $this->school->id)->where('system_key', $key)->firstOrFail();
    }

    private function chatList(User $u): array
    {
        $this->actingAs($u)->get('/chat')->assertOk();

        return $this->actingAs($u)->getJson('/chat/list')->json('conversations');
    }

    public function test_a_parent_gets_their_branchs_parents_channel_and_their_childs_class_group_only(): void
    {
        $list = collect($this->chatList($this->parentA));

        $this->assertEqualsCanonicalizing(['parents', 'class'], $list->pluck('system')->all());
        $this->assertTrue($list->every(fn ($c) => $c['channel']), 'both start read-only for families');
        $this->assertTrue($this->group("parents:{$this->branchA->id}")->participants()->where('user_id', $this->parentA->id)->exists());
        $this->assertFalse(Conversation::where('system_key', "parents:{$this->branchB->id}")->whereHas('participants', fn ($q) => $q->where('user_id', $this->parentA->id))->exists());
    }

    public function test_only_the_school_posts_in_the_parents_channel_and_it_reaches_parents_who_joined_later(): void
    {
        $this->chatList($this->parentA);
        $channel = $this->group("parents:{$this->branchA->id}");
        $this->actingAs($this->parentA)->postJson("/chat/{$channel->id}/messages", ['body' => 'hi all'])->assertForbidden();

        $late = $this->makeParent($this->studentA);   // never opened Chat yet
        $this->actingAs($this->owner)->postJson("/chat/{$channel->id}/messages", ['body' => 'School closed on Friday'])->assertOk();

        $this->assertSame(1, \App\Http\Controllers\ChatController::unreadCount($this->parentA));
        $this->assertSame(1, \App\Http\Controllers\ChatController::unreadCount($late));
        $this->assertSame(0, \App\Http\Controllers\ChatController::unreadCount($this->parentB), 'the other branch does not get it');
    }

    public function test_the_homeroom_teacher_runs_the_class_group_and_can_let_parents_reply(): void
    {
        $this->chatList($this->parentA);
        $class = $this->group("class:{$this->sectionA->id}");
        $this->actingAs($this->teacher)->postJson("/chat/{$class->id}/messages", ['body' => 'Homework: page 4'])->assertOk();
        $this->actingAs($this->parentA)->postJson("/chat/{$class->id}/messages", ['body' => 'ok'])->assertForbidden();

        // a read-only parent is offered a private chat with the teacher instead
        $active = $this->props($this->actingAs($this->parentA)->get("/chat/{$class->id}"))['active'];
        $this->assertSame($this->teacher->id, $active['ask']['id']);

        $other = $this->makeUser('teacher', $this->branchA->id);
        $this->actingAs($other)->patch("/chat/{$class->id}", ['only_admins_post' => false])->assertForbidden();
        $this->actingAs($this->teacher)->patch("/chat/{$class->id}", ['only_admins_post' => false])->assertRedirect();
        $this->actingAs($this->parentA)->postJson("/chat/{$class->id}/messages", ['body' => 'Thank you'])->assertOk();
        $this->assertSame('class:'.$this->sectionA->id, $class->fresh()->system_key, 'the name and key cannot be changed');
    }

    public function test_families_do_not_see_each_other_in_the_member_list(): void
    {
        $neighbour = $this->makeParent($this->makeStudent($this->branchA, $this->sectionA, 'Kidist', 'STU-K'));
        $this->chatList($neighbour);
        $class = $this->group("class:{$this->sectionA->id}");
        $this->chatList($this->parentA);

        $members = collect($this->props($this->actingAs($this->parentA)->get("/chat/{$class->id}"))['active']['members'])->pluck('id');
        $this->assertTrue($members->contains($this->teacher->id));
        $this->assertFalse($members->contains($neighbour->id));

        $all = collect($this->props($this->actingAs($this->teacher)->get("/chat/{$class->id}"))['active']['members'])->pluck('id');
        $this->assertTrue($all->contains($neighbour->id), 'the teacher sees the whole class');
    }

    public function test_staff_and_teacher_groups_follow_the_branch_and_everyone_there_can_write(): void
    {
        $teacherB = $this->makeUser('teacher', $this->branchB->id);
        $accountant = $this->makeUser('accountant', $this->branchA->id);
        $this->chatList($this->teacher);
        $this->chatList($teacherB);
        $this->chatList($accountant);
        $this->chatList($this->parentA);

        $staff = $this->group("staff:{$this->branchA->id}");
        $teachers = $this->group("teachers:{$this->branchA->id}");
        $ids = fn (Conversation $c) => $c->participants()->pluck('user_id');

        $this->assertTrue($ids($staff)->contains($this->teacher->id));
        $this->assertTrue($ids($staff)->contains($accountant->id));
        $this->assertTrue($ids($staff)->contains($this->owner->id), "the owner is in every branch's staff group");
        $this->assertFalse($ids($staff)->contains($teacherB->id));
        $this->assertFalse($ids($staff)->contains($this->parentA->id));
        $this->assertTrue($ids($teachers)->contains($this->teacher->id));
        $this->assertFalse($ids($teachers)->contains($accountant->id));

        $this->actingAs($accountant)->postJson("/chat/{$staff->id}/messages", ['body' => 'Payday tomorrow'])->assertOk();
        $this->actingAs($teacherB)->postJson("/chat/{$staff->id}/messages", ['body' => 'x'])->assertForbidden();
    }

    public function test_school_groups_cannot_be_managed_by_hand(): void
    {
        $this->chatList($this->teacher);
        $this->chatList($this->parentA);
        $class = $this->group("class:{$this->sectionA->id}");

        $this->actingAs($this->teacher)->post("/chat/{$class->id}/members", ['user_ids' => [$this->owner->id]])->assertStatus(422);
        $this->actingAs($this->teacher)->delete("/chat/{$class->id}/members/{$this->parentA->id}")->assertStatus(422);
        $this->actingAs($this->parentA)->delete("/chat/{$class->id}/members/{$this->parentA->id}")->assertStatus(422);
    }

    public function test_when_a_child_changes_class_the_parent_moves_with_them(): void
    {
        $this->chatList($this->parentA);
        $old = $this->group("class:{$this->sectionA->id}");
        $sectionA2 = Section::create(['branch_id' => $this->branchA->id, 'grade_id' => $this->grade->id, 'academic_year_id' => $this->year->id, 'name' => 'A2']);
        Enrollment::where('student_id', $this->studentA->id)->update(['status' => 'transferred']);
        Enrollment::create(['student_id' => $this->studentA->id, 'section_id' => $sectionA2->id, 'enrolled_on' => '2026-10-01', 'status' => 'active']);

        $systems = collect($this->chatList($this->parentA))->pluck('id');
        $this->assertFalse($systems->contains($old->id));
        $this->assertTrue($systems->contains($this->group("class:{$sectionA2->id}")->id));
    }

    public function test_group_names_follow_the_readers_language(): void
    {
        $this->chatList($this->parentA);
        $c = $this->group("parents:{$this->branchA->id}");
        app()->setLocale('en');
        $this->assertSame('Parents · Main', ChatGroups::title($c));
        app()->setLocale('am');
        $this->assertSame('ወላጆች · Main', ChatGroups::title($c));
    }

    public function test_old_announcement_and_complaint_links_open_chat(): void
    {
        $this->actingAs($this->parentA)->get('/announcements')->assertRedirect('/chat');
        $this->actingAs($this->parentA)->get('/complaints/create')->assertRedirect('/chat');
        $this->actingAs($this->owner)->get('/announcements/new')->assertRedirect('/chat');
    }

    public function test_the_older_per_child_messages_move_into_one_to_one_chats_once(): void
    {
        \App\Models\ParentMessage::create(['student_id' => $this->studentA->id, 'sender_id' => $this->teacher->id, 'body' => 'Almaz did well today', 'section_id' => $this->sectionA->id]);
        \App\Models\ParentMessage::create(['student_id' => $this->studentA->id, 'sender_id' => $this->parentA->id, 'body' => 'Thank you!']);
        \App\Models\ParentMessage::create(['student_id' => $this->studentB->id, 'sender_id' => $this->parentB->id, 'body' => 'Question about fees']);

        \App\Support\LegacyMessagesImport::run();
        \App\Support\LegacyMessagesImport::run();   // running twice copies nothing twice

        $chat = Conversation::where('type', 'direct')->whereHas('participants', fn ($q) => $q->where('user_id', $this->teacher->id))
            ->whereHas('participants', fn ($q) => $q->where('user_id', $this->parentA->id))->firstOrFail();
        $this->assertSame(['[Almaz] Almaz did well today', '[Almaz] Thank you!'], $chat->messages()->orderBy('id')->pluck('body')->all());
        $this->assertSame(0, \App\Http\Controllers\ChatController::unreadCount($this->parentA), 'old history arrives already read');

        // only the family wrote, and that class has no teacher: it goes to the owner
        $toOwner = Conversation::where('type', 'direct')->whereHas('participants', fn ($q) => $q->where('user_id', $this->owner->id))
            ->whereHas('participants', fn ($q) => $q->where('user_id', $this->parentB->id))->firstOrFail();
        $this->assertSame(1, $toOwner->messages()->count());
    }

    public function test_message_about_a_child_opens_the_right_chat_and_old_messages_links_open_chat(): void
    {
        $this->actingAs($this->parentA)->get("/students/{$this->studentA->id}/messages")->assertRedirect();
        $c = Conversation::where('type', 'direct')->latest('id')->firstOrFail();
        $this->assertEqualsCanonicalizing([$this->parentA->id, $this->teacher->id], $c->participants()->pluck('user_id')->all());

        $this->actingAs($this->teacher)->get("/students/{$this->studentA->id}/messages")->assertRedirect(route('chat.show', $c));
        $this->actingAs($this->parentA)->get("/students/{$this->studentB->id}/messages")->assertForbidden();
        $this->actingAs($this->parentA)->get('/messages')->assertRedirect('/chat');

        $this->actingAs($this->teacher)->get("/sections/{$this->sectionA->id}/chat")
            ->assertRedirect(route('chat.show', $this->group("class:{$this->sectionA->id}")));
        $other = $this->makeUser('teacher', $this->branchA->id);
        $this->actingAs($other)->get("/sections/{$this->sectionA->id}/chat")->assertForbidden();
    }
}
