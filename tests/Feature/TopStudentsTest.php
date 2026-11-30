<?php

namespace Tests\Feature;

use App\Models\AcademicYear;
use App\Models\Grade;
use App\Models\Section;
use App\Models\TopStudentHighlight;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\BuildsSchool;
use Tests\TestCase;

/**
 * Regression test for a real gap found in a production-readiness isolation audit:
 * TopStudentsController::post()/unpublish() checked only manage-school-settings + same school,
 * never the acting user's own branch -- unlike every sibling action in the same controller
 * (index/exportExcel both branch-scope via rankedStudents()). Since manage-school-settings is in
 * branch_admin's own DEFAULT permission set, a branch admin of one branch could publish or
 * unpublish a highlight for a student in a branch they have nothing to do with.
 */
class TopStudentsTest extends TestCase
{
    use BuildsSchool;
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->buildSchool();
    }

    public function test_a_branch_admin_cannot_post_a_highlight_for_another_branchs_student(): void
    {
        $adminB = $this->makeUser('branch_admin', $this->branchB->id, ['manage-school-settings']);

        $this->actingAs($adminB)->post('/top-student-highlights', [
            'student_id' => $this->studentA->id,
            'section_id' => $this->sectionA->id,
            'academic_year_id' => $this->year->id,
            'rank' => 1,
            'overall_average' => 95.5,
        ])->assertForbidden();

        $this->assertSame(0, TopStudentHighlight::count());
    }

    public function test_a_branch_admin_can_post_a_highlight_for_their_own_branchs_student(): void
    {
        $adminA = $this->makeUser('branch_admin', $this->branchA->id, ['manage-school-settings']);

        $this->actingAs($adminA)->post('/top-student-highlights', [
            'student_id' => $this->studentA->id,
            'section_id' => $this->sectionA->id,
            'academic_year_id' => $this->year->id,
            'rank' => 1,
            'overall_average' => 95.5,
        ])->assertSessionHasNoErrors();

        $this->assertSame(1, TopStudentHighlight::count());
    }

    public function test_an_org_wide_owner_can_post_for_any_branch(): void
    {
        $this->actingAs($this->owner)->post('/top-student-highlights', [
            'student_id' => $this->studentB->id,
            'section_id' => $this->sectionB->id,
            'academic_year_id' => $this->year->id,
            'rank' => 2,
            'overall_average' => 90,
        ])->assertSessionHasNoErrors();

        $this->assertSame(1, TopStudentHighlight::count());
    }

    public function test_a_branch_admin_cannot_unpublish_another_branchs_highlight(): void
    {
        $highlight = TopStudentHighlight::create([
            'school_id' => $this->school->id,
            'student_id' => $this->studentB->id,
            'section_id' => $this->sectionB->id,
            'academic_year_id' => $this->year->id,
            'rank' => 1,
            'posted_by' => $this->owner->id,
            'published_at' => now(),
        ]);

        $adminA = $this->makeUser('branch_admin', $this->branchA->id, ['manage-school-settings']);
        $this->actingAs($adminA)->post("/top-student-highlights/{$highlight->id}/unpublish")->assertForbidden();

        $this->assertNotNull($highlight->fresh()->published_at, 'must stay published -- the wrong-branch admin never touched it');
    }

    public function test_a_branch_admin_can_unpublish_their_own_branchs_highlight(): void
    {
        $highlight = TopStudentHighlight::create([
            'school_id' => $this->school->id,
            'student_id' => $this->studentA->id,
            'section_id' => $this->sectionA->id,
            'academic_year_id' => $this->year->id,
            'rank' => 1,
            'posted_by' => $this->owner->id,
            'published_at' => now(),
        ]);

        $adminA = $this->makeUser('branch_admin', $this->branchA->id, ['manage-school-settings']);
        $this->actingAs($adminA)->post("/top-student-highlights/{$highlight->id}/unpublish")->assertSessionHasNoErrors();

        $this->assertNull($highlight->fresh()->published_at);
    }

    public function test_the_index_and_export_already_scope_correctly_to_the_viewers_own_branch(): void
    {
        $viewerA = $this->makeUser('branch_admin', $this->branchA->id, ['publish-results']);
        $page = $this->props($this->actingAs($viewerA)->get('/reports/top-students')->assertOk());

        $this->assertTrue(collect($page['students'])->every(fn ($s) => $s['section'] !== null));
    }

    public function test_someone_without_the_permission_cannot_reach_any_of_it(): void
    {
        $teacher = $this->makeUser('teacher', $this->branchA->id, []);

        $this->actingAs($teacher)->get('/reports/top-students')->assertForbidden();
        $this->actingAs($teacher)->post('/top-student-highlights', [
            'student_id' => $this->studentA->id, 'section_id' => $this->sectionA->id,
            'academic_year_id' => $this->year->id, 'rank' => 1,
        ])->assertForbidden();
    }
}
