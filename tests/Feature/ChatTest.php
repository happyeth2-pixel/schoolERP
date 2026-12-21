<?php

namespace Tests\Feature;

use App\Models\ChatMessage;
use App\Models\Conversation;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Tests\Concerns\BuildsSchool;
use Tests\TestCase;

/** Chat: who may talk to whom, files and the owner's size limit, privacy of conversations, read state. */
class ChatTest extends TestCase
{
    use BuildsSchool;
    use RefreshDatabase;

    private User $teacher;     // homeroom teacher of section A
    private User $otherTeacher; // teaches nobody's homeroom
    private User $parentA;     // parent of studentA (branch A)
    private User $parentB;     // parent of studentB (branch B)

    protected function setUp(): void
    {
        parent::setUp();
        $this->buildSchool();
        Storage::fake('local');

        $this->teacher = $this->makeUser('teacher', $this->branchA->id);
        $this->otherTeacher = $this->makeUser('teacher', $this->branchA->id);
        $this->sectionA->update(['class_teacher_id' => $this->teacher->id]);
        $this->parentA = $this->makeUser('parent', $this->branchA->id);
        $this->parentA->children()->attach($this->studentA->id, ['relationship' => 'mother']);
        $this->parentB = $this->makeUser('parent', $this->branchB->id);
        $this->parentB->children()->attach($this->studentB->id, ['relationship' => 'father']);
    }

    private function direct(User $from, User $to): Conversation
    {
        $this->actingAs($from)->post('/chat/direct', ['user_id' => $to->id])->assertRedirect();

        return Conversation::where('type', 'direct')->latest('id')->firstOrFail();
    }

    public function test_a_parent_chats_with_their_childs_class_teacher_and_never_with_other_parents(): void
    {
        $c = $this->direct($this->parentA, $this->teacher);
        $this->actingAs($this->parentA)->postJson("/chat/{$c->id}/messages", ['body' => 'Hello teacher'])->assertOk();

        $this->actingAs($this->parentA)->post('/chat/direct', ['user_id' => $this->parentB->id])->assertForbidden();

        $names = collect($this->actingAs($this->parentA)->getJson('/chat/contacts')->json('contacts'))->pluck('id');
        $this->assertTrue($names->contains($this->teacher->id));
        $this->assertFalse($names->contains($this->otherTeacher->id));
        $this->assertFalse($names->contains($this->parentB->id));
    }

    public function test_all_staff_of_a_school_can_chat_with_each_other_across_branches(): void
    {
        $teacherB = $this->makeUser('teacher', $this->branchB->id);
        $accountantB = $this->makeUser('accountant', $this->branchB->id);
        $secondOwner = $this->makeUser('owner', null);

        // teacher <-> teacher on another campus, staff <-> staff, owner <-> owner
        $this->actingAs($this->teacher)->post('/chat/direct', ['user_id' => $teacherB->id])->assertRedirect();
        $this->actingAs($accountantB)->post('/chat/direct', ['user_id' => $this->teacher->id])->assertRedirect();
        $this->actingAs($this->owner)->post('/chat/direct', ['user_id' => $secondOwner->id])->assertRedirect();
        $this->actingAs($this->owner)->post('/chat/direct', ['user_id' => $teacherB->id])->assertRedirect();
        $this->actingAs($this->owner)->post('/chat/direct', ['user_id' => $this->parentB->id])->assertRedirect();

        // the new-chat list shows them, with the other campus named
        $row = collect($this->actingAs($this->teacher)->getJson('/chat/contacts')->json('contacts'))->firstWhere('id', $teacherB->id);
        $this->assertNotNull($row, 'a teacher on another campus is in the list');
        $this->assertStringContainsString($this->branchB->name, $row['subtitle']);

        // still never: another school
        $otherSchool = $this->school->replicate();
        $otherSchool->name = 'Elsewhere Academy';
        foreach (['slug', 'code', 'subdomain'] as $unique) {
            if (array_key_exists($unique, $otherSchool->getAttributes())) {
                $otherSchool->{$unique} = 'elsewhere-'.\Illuminate\Support\Str::random(5);
            }
        }
        $otherSchool->save();
        $stranger = $this->makeUser('teacher', null);
        $stranger->update(['school_id' => $otherSchool->id]);
        $this->actingAs($this->teacher)->post('/chat/direct', ['user_id' => $stranger->id])->assertForbidden();
    }

    public function test_staff_who_message_families_reach_any_parent_and_find_them_by_search(): void
    {
        // a teacher reaches a parent of another class and another branch; the list finds them by name or child
        $this->actingAs($this->teacher)->post('/chat/direct', ['user_id' => $this->parentB->id])->assertRedirect();
        $found = collect($this->actingAs($this->teacher)->getJson('/chat/contacts?q='.urlencode($this->parentB->name))->json('contacts'))->pluck('id');
        $this->assertTrue($found->contains($this->parentB->id), 'search finds any parent of the school');
        $unsearched = collect($this->actingAs($this->teacher)->getJson('/chat/contacts')->json('contacts'))->pluck('id');
        $this->assertFalse($unsearched->contains($this->parentB->id), 'without a search, the list starts with their own families');

        // the parent can answer, and finds that teacher by name
        $this->actingAs($this->parentB)->post('/chat/direct', ['user_id' => $this->teacher->id])->assertRedirect();

        // staff without the permission, and parent <-> parent, stay closed
        $cashier = $this->makeUser('accountant', $this->branchA->id);
        $cashier->revokePermissionTo('parent-messages');
        $this->actingAs($cashier->fresh())->post('/chat/direct', ['user_id' => $this->parentA->id])->assertForbidden();
        $this->actingAs($this->parentA)->post('/chat/direct', ['user_id' => $this->parentB->id])->assertForbidden();
    }

    public function test_group_members_can_be_messaged_where_the_rule_allows(): void
    {
        $this->actingAs($this->owner)->post('/chat/groups', ['title' => 'Mixed', 'user_ids' => [$this->teacher->id, $this->parentA->id]]);
        $group = Conversation::where('title', 'Mixed')->firstOrFail();

        $members = collect($this->actingAs($this->teacher)->get("/chat/{$group->id}")->original->getData()['page']['props']['active']['members'])->keyBy('id');
        $this->assertTrue($members[$this->parentA->id]['can_message'], 'a teacher may message a parent from the member list');
        $this->assertTrue($members[$this->owner->id]['can_message'], 'and a colleague');
        $this->assertFalse($members[$this->teacher->id]['can_message'], 'never yourself');

        $seen = collect($this->actingAs($this->parentA)->get("/chat/{$group->id}")->original->getData()['page']['props']['active']['members'])->keyBy('id');
        $this->assertTrue($seen[$this->teacher->id]['can_message'], 'a parent may message the staff in the group');
    }

    public function test_starting_the_same_chat_twice_reuses_it(): void
    {
        $a = $this->direct($this->teacher, $this->parentA);
        $b = $this->direct($this->parentA, $this->teacher);
        $this->assertSame($a->id, $b->id);
        $this->assertSame(1, Conversation::count());
    }

    public function test_outsiders_cannot_read_messages_or_files(): void
    {
        $c = $this->direct($this->parentA, $this->teacher);
        $this->actingAs($this->parentA)->post("/chat/{$c->id}/messages", ['file' => UploadedFile::fake()->image('report.jpg')], ['Accept' => 'application/json'])->assertOk();
        $m = ChatMessage::firstOrFail();
        $this->assertSame('image', $m->kind);

        $this->actingAs($this->otherTeacher)->get("/chat/{$c->id}")->assertForbidden();
        $this->actingAs($this->otherTeacher)->getJson("/chat/{$c->id}/messages")->assertForbidden();
        $this->actingAs($this->otherTeacher)->get("/chat/files/{$m->id}")->assertForbidden();
        $this->actingAs($this->teacher)->get("/chat/files/{$m->id}")->assertOk();
    }

    public function test_files_over_the_owners_limit_and_dangerous_types_are_refused(): void
    {
        $this->school->update(['chat_max_upload_mb' => 1]);
        $c = $this->direct($this->parentA, $this->teacher);

        $this->actingAs($this->parentA)->postJson("/chat/{$c->id}/messages", ['file' => UploadedFile::fake()->create('big.pdf', 2048, 'application/pdf')])
            ->assertStatus(422)->assertJsonValidationErrors('file');
        $this->actingAs($this->parentA)->postJson("/chat/{$c->id}/messages", ['file' => UploadedFile::fake()->create('virus.exe', 10)])
            ->assertStatus(422)->assertJsonValidationErrors('file');
        $this->actingAs($this->parentA)->postJson("/chat/{$c->id}/messages", ['file' => UploadedFile::fake()->create('notes.pdf', 100, 'application/pdf')])->assertOk();
        $this->assertSame(1, ChatMessage::count());
    }

    public function test_the_owner_or_an_admin_sets_the_limit_and_it_never_exceeds_the_server(): void
    {
        $server = \App\Support\UploadLimit::serverMaxMb();
        $payload = fn ($mb) => array_merge($this->school->only(['name', 'calendar_preference', 'missing_mark_policy', 'discount_limit_percent', 'waiver_limit_amount', 'payment_due_days', 'allow_overlapping_terms']), [
            'calendar_preference' => $this->school->calendar_preference ?? 'both', 'missing_mark_policy' => $this->school->missing_mark_policy ?? 'exclude',
            'discount_limit_percent' => 10, 'waiver_limit_amount' => 1000, 'payment_due_days' => 14, 'allow_overlapping_terms' => false,
            'enabled_languages' => ['en'], 'chat_max_upload_mb' => $mb,
        ]);

        $this->actingAs($this->owner)->patch('/settings/school', $payload(5))->assertSessionHasNoErrors();
        $this->assertSame(5, (int) $this->school->fresh()->chat_max_upload_mb);
        $this->actingAs($this->owner)->patch('/settings/school', $payload($server + 1))->assertSessionHasErrors('chat_max_upload_mb');
        $this->actingAs($this->teacher)->patch('/settings/school', $payload(5))->assertForbidden();
    }

    public function test_unread_counts_and_read_ticks(): void
    {
        $c = $this->direct($this->parentA, $this->teacher);
        $id = $this->actingAs($this->parentA)->postJson("/chat/{$c->id}/messages", ['body' => 'one'])->json('message.id');
        $this->actingAs($this->parentA)->postJson("/chat/{$c->id}/messages", ['body' => 'two']);

        $this->assertSame(2, $this->actingAs($this->teacher)->getJson('/chat/unread')->json('count'));
        $this->assertSame(0, $this->actingAs($this->parentA)->getJson('/chat/unread')->json('count'));

        $this->actingAs($this->teacher)->postJson("/chat/{$c->id}/read", ['up_to' => $id + 1])->assertOk();
        $this->assertSame(0, $this->actingAs($this->teacher)->getJson('/chat/unread')->json('count'));
        $this->assertSame($id + 1, $this->actingAs($this->parentA)->getJson("/chat/{$c->id}/messages")->json('others_read_up_to'));
    }

    public function test_only_the_sender_edits_but_either_person_deletes_and_the_content_is_erased(): void
    {
        $c = $this->direct($this->parentA, $this->teacher);
        $id = $this->actingAs($this->parentA)->postJson("/chat/{$c->id}/messages", ['body' => 'secret'])->json('message.id');

        $this->actingAs($this->teacher)->patchJson("/chat/messages/{$id}", ['body' => 'changed'])->assertForbidden();
        $this->actingAs($this->parentA)->patchJson("/chat/messages/{$id}", ['body' => 'fixed'])->assertOk()->assertJsonPath('message.edited', true);
        // someone outside the chat cannot touch it
        $this->actingAs($this->otherTeacher)->deleteJson("/chat/messages/{$id}")->assertForbidden();
        // the receiver can remove it, like WhatsApp/Telegram
        $this->actingAs($this->teacher)->deleteJson("/chat/messages/{$id}")->assertOk()
            ->assertJsonPath('message.body', null)->assertJsonPath('message.deleted', true)->assertJsonPath('message.deleted_by', $this->teacher->id);

        $this->assertSoftDeleted('chat_messages', ['id' => $id, 'body' => null, 'deleted_by_id' => $this->teacher->id]);
        $this->assertDatabaseHas('audit_logs', ['action' => 'chat.message_deleted']);
        $this->actingAs($this->parentA)->deleteJson("/chat/messages/{$id}")->assertNotFound();
    }

    public function test_deleting_a_file_message_erases_the_file_from_storage(): void
    {
        $c = $this->direct($this->parentA, $this->teacher);
        $id = $this->actingAs($this->teacher)->post("/chat/{$c->id}/messages", ['file' => UploadedFile::fake()->create('report.pdf', 200, 'application/pdf')], ['Accept' => 'application/json'])
            ->assertOk()->json('message.id');
        $path = ChatMessage::findOrFail($id)->file_path;
        Storage::disk('local')->assertExists($path);

        $this->actingAs($this->teacher)->deleteJson("/chat/messages/{$id}")->assertOk()->assertJsonPath('message.file', null);

        Storage::disk('local')->assertMissing($path);
        $row = ChatMessage::withTrashed()->findOrFail($id);
        $this->assertNull($row->file_path);
        $this->assertNull($row->file_name);
        $this->actingAs($this->parentA)->get("/chat/files/{$id}")->assertNotFound();
    }

    public function test_in_a_group_only_the_sender_or_an_admin_deletes(): void
    {
        $this->actingAs($this->teacher)->post('/chat/groups', ['title' => 'Class A', 'section_ids' => [$this->sectionA->id]])->assertRedirect();
        $g = Conversation::where('type', 'group')->firstOrFail();
        $parentMsg = $this->actingAs($this->parentA)->postJson("/chat/{$g->id}/messages", ['body' => 'hello'])->json('message.id');
        $teacherMsg = $this->actingAs($this->teacher)->postJson("/chat/{$g->id}/messages", ['body' => 'welcome'])->json('message.id');

        $this->actingAs($this->parentA)->deleteJson("/chat/messages/{$teacherMsg}")->assertForbidden();
        $this->actingAs($this->teacher)->deleteJson("/chat/messages/{$parentMsg}")->assertOk(); // the group's admin
    }

    public function test_a_teacher_makes_a_class_parents_group_and_a_notice_board_group_blocks_replies(): void
    {
        $this->actingAs($this->teacher)->post('/chat/groups', [
            'title' => 'Grade A parents', 'section_ids' => [$this->sectionA->id, $this->sectionB->id], 'only_admins_post' => true,
        ])->assertRedirect();
        $g = Conversation::where('type', 'group')->firstOrFail();

        // only section A's parent: the teacher is not homeroom of B, so B's families are not added
        $this->assertEqualsCanonicalizing([$this->teacher->id, $this->parentA->id], $g->participants()->pluck('user_id')->all());
        $this->actingAs($this->teacher)->postJson("/chat/{$g->id}/messages", ['body' => 'Trip on Friday'])->assertOk();
        $this->actingAs($this->parentA)->postJson("/chat/{$g->id}/messages", ['body' => 'ok'])->assertForbidden();

        $this->actingAs($this->parentA)->post('/chat/groups', ['title' => 'x', 'user_ids' => [$this->teacher->id]])->assertForbidden();
        $this->assertDatabaseHas('audit_logs', ['action' => 'chat.group_created']);
    }

    public function test_a_direct_chat_becomes_read_only_when_the_teacher_may_no_longer_message_parents(): void
    {
        $c = $this->direct($this->parentA, $this->teacher);
        $this->teacher->revokePermissionTo('parent-messages');
        app(\Spatie\Permission\PermissionRegistrar::class)->forgetCachedPermissions();

        $this->actingAs($this->parentA)->postJson("/chat/{$c->id}/messages", ['body' => 'still there?'])->assertForbidden();
        $this->actingAs($this->parentA)->get("/chat/{$c->id}")->assertOk()->assertInertia(fn ($p) => $p->where('active.can_post', false));
    }
}
