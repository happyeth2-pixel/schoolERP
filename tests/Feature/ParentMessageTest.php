<?php

namespace Tests\Feature;

use App\Models\AuditLog;
use App\Models\ParentMessage;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\BuildsSchool;
use Tests\TestCase;

/**
 * Production-readiness audit: ParentMessageController had zero dedicated test coverage despite being
 * the most privacy-sensitive communication channel in the app (private family<->staff messages).
 * Authorization lives in StudentPolicy (viewMessages/sendMessage) -- this file pins down that the
 * branch-scoping and "only the CURRENT homeroom teacher, not any teacher" rules actually hold at the
 * HTTP layer, and that message text never leaks into the shared audit trail.
 */
class ParentMessageTest extends TestCase
{
    use BuildsSchool;
    use RefreshDatabase;

    private const SENTINEL = 'Private-Family-Message-Sentinel-XYZ';

    protected function setUp(): void
    {
        parent::setUp();
        $this->buildSchool();
    }

    public function test_a_guardian_can_send_and_view_regardless_of_branch(): void
    {
        $parent = $this->makeParent($this->studentB);

        $this->actingAs($parent)->post("/students/{$this->studentB->id}/messages", ['body' => self::SENTINEL])
            ->assertSessionHasNoErrors();

        $page = $this->props($this->actingAs($parent)->get("/students/{$this->studentB->id}/messages")->assertOk());
        $this->assertSame(self::SENTINEL, $page['messages'][0]['body']);
    }

    public function test_a_guardian_cannot_message_a_child_that_is_not_theirs(): void
    {
        $parent = $this->makeParent($this->studentA);

        // Parents/students get a 404, not a 403, for anything that isn't theirs (StudentPolicy's
        // ScopesToBranch::deny()) -- deliberately indistinguishable from a wrong ID in the URL.
        $this->actingAs($parent)->get("/students/{$this->studentB->id}/messages")->assertNotFound();
        $this->actingAs($parent)->post("/students/{$this->studentB->id}/messages", ['body' => 'x'])->assertNotFound();
    }

    public function test_staff_with_parent_messages_permission_cannot_reach_another_branchs_student(): void
    {
        $staffB = $this->makeUser('branch_admin', $this->branchB->id, ['parent-messages']);

        $this->actingAs($staffB)->get("/students/{$this->studentA->id}/messages")->assertForbidden();
        $this->actingAs($staffB)->post("/students/{$this->studentA->id}/messages", ['body' => 'x'])->assertForbidden();
        $this->assertSame(0, ParentMessage::count());
    }

    public function test_a_teacher_who_is_not_the_students_current_homeroom_teacher_cannot_send(): void
    {
        $otherTeacher = $this->makeUser('teacher', $this->branchA->id, ['parent-messages']);

        $this->actingAs($otherTeacher)->post("/students/{$this->studentA->id}/messages", ['body' => 'x'])->assertForbidden();
    }

    public function test_the_current_homeroom_teacher_can_send_and_is_the_named_contact_for_the_parent(): void
    {
        $teacher = $this->makeUser('teacher', $this->branchA->id, ['parent-messages']);
        $this->sectionA->update(['class_teacher_id' => $teacher->id]);

        $this->actingAs($teacher)->post("/students/{$this->studentA->id}/messages", ['body' => self::SENTINEL])
            ->assertSessionHasNoErrors();

        $parent = $this->makeParent($this->studentA);
        $page = $this->props($this->actingAs($parent)->get("/students/{$this->studentA->id}/messages")->assertOk());
        $this->assertSame('homeroom_teacher', $page['contact']['role']);
        $this->assertSame($teacher->name, $page['contact']['name']);
    }

    public function test_a_branch_admin_in_scope_without_parent_messages_permission_is_refused(): void
    {
        $adminA = $this->makeUser('branch_admin', $this->branchA->id, []);

        $this->actingAs($adminA)->get("/students/{$this->studentA->id}/messages")->assertForbidden();
    }

    public function test_only_the_sections_own_homeroom_teacher_branch_admin_or_owner_can_broadcast(): void
    {
        $teacher = $this->makeUser('teacher', $this->branchA->id, ['parent-messages']);
        $otherTeacher = $this->makeUser('teacher', $this->branchA->id, ['parent-messages']);
        $this->sectionA->update(['class_teacher_id' => $teacher->id]);

        $this->actingAs($otherTeacher)->post("/sections/{$this->sectionA->id}/messages", ['body' => 'x'])->assertForbidden();
        $this->actingAs($teacher)->post("/sections/{$this->sectionA->id}/messages", ['body' => self::SENTINEL])->assertSessionHasNoErrors();
    }

    public function test_a_branch_admin_cannot_broadcast_to_another_branchs_section(): void
    {
        $adminA = $this->makeUser('branch_admin', $this->branchA->id, ['parent-messages']);

        $this->actingAs($adminA)->post("/sections/{$this->sectionB->id}/messages", ['body' => 'x'])->assertForbidden();
    }

    public function test_an_org_wide_owner_can_message_or_broadcast_to_any_branch(): void
    {
        $this->actingAs($this->owner)->post("/students/{$this->studentB->id}/messages", ['body' => 'x'])->assertSessionHasNoErrors();
        $this->actingAs($this->owner)->post("/sections/{$this->sectionB->id}/messages", ['body' => 'y'])->assertSessionHasNoErrors();
    }

    public function test_message_text_never_appears_in_the_shared_audit_trail(): void
    {
        $parent = $this->makeParent($this->studentA);
        $this->actingAs($parent)->post("/students/{$this->studentA->id}/messages", ['body' => self::SENTINEL]);

        $entry = AuditLog::where('action', 'parent_message.sent')->firstOrFail();
        $this->assertStringNotContainsString(self::SENTINEL, json_encode($entry->toArray()));
    }

    public function test_a_broadcast_fans_out_to_every_actively_enrolled_student_in_the_section(): void
    {
        $second = $this->makeStudent($this->branchA, $this->sectionA, 'Second', 'STU-A2');
        $teacher = $this->makeUser('teacher', $this->branchA->id, ['parent-messages']);
        $this->sectionA->update(['class_teacher_id' => $teacher->id]);

        $this->actingAs($teacher)->post("/sections/{$this->sectionA->id}/messages", ['body' => 'Homework today'])
            ->assertSessionHasNoErrors();

        $this->assertSame(2, ParentMessage::where('body', 'Homework today')->count());
        $this->assertTrue(ParentMessage::whereNotNull('broadcast_id')->pluck('student_id')->contains($second->id));
    }
}
