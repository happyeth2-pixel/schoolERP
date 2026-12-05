<?php

namespace Tests\Feature;

use App\Models\Exam;
use App\Models\Mark;
use App\Models\MarkBatch;
use App\Models\Subject;
use App\Models\TeachingAssignment;
use App\Models\Term;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Maatwebsite\Excel\Facades\Excel;
use Tests\Concerns\BuildsSchool;
use Tests\TestCase;

/**
 * A teacher's own "Export to Excel" on their class's marks screen (MarkBatchController::exportExcel):
 * one exam's raw scores, or (by default) each of their own subjects' cumulative average -- in both
 * cases limited to the subjects THIS teacher actually teaches in that section, never a colleague's,
 * even though the whole class may have more subjects than that.
 */
class MarkBatchExportTest extends TestCase
{
    use BuildsSchool;
    use RefreshDatabase;

    private Subject $math;

    private Subject $english;

    private Exam $midterm;

    private Exam $final;

    private $mathTeacher;

    protected function setUp(): void
    {
        parent::setUp();
        $this->buildSchool();

        $this->math = Subject::create(['school_id' => $this->school->id, 'name' => 'Math', 'code' => 'MTH']);
        $this->english = Subject::create(['school_id' => $this->school->id, 'name' => 'English', 'code' => 'ENG']);
        $term = Term::create(['academic_year_id' => $this->year->id, 'name' => 'T1', 'start_date' => '2026-09-01', 'end_date' => '2026-12-20']);
        $this->midterm = Exam::create(['school_id' => $this->school->id, 'term_id' => $term->id, 'name' => 'Midterm', 'weight_percent' => 50]);
        $this->final = Exam::create(['school_id' => $this->school->id, 'term_id' => $term->id, 'name' => 'Final', 'weight_percent' => 50]);

        $this->mathTeacher = $this->makeUser('teacher', $this->branchA->id, ['enter-marks']);
        $englishTeacher = $this->makeUser('teacher', $this->branchA->id, ['enter-marks']);
        TeachingAssignment::create(['section_id' => $this->sectionA->id, 'subject_id' => $this->math->id, 'teacher_id' => $this->mathTeacher->id]);
        TeachingAssignment::create(['section_id' => $this->sectionA->id, 'subject_id' => $this->english->id, 'teacher_id' => $englishTeacher->id]);

        $enrollment = $this->studentA->currentEnrollment;
        $this->publish($this->math, $this->midterm, $this->mathTeacher, [$enrollment->id => [80, 100]]);
        $this->publish($this->math, $this->final, $this->mathTeacher, [$enrollment->id => [60, 100]]);
        $this->publish($this->english, $this->midterm, $englishTeacher, [$enrollment->id => [95, 100]]);
    }

    private function publish(Subject $subject, Exam $exam, $teacher, array $scores): MarkBatch
    {
        $batch = MarkBatch::create([
            'exam_id' => $exam->id, 'section_id' => $this->sectionA->id, 'subject_id' => $subject->id,
            'teacher_id' => $teacher->id, 'status' => 'draft',
        ]);
        foreach ($scores as $enrollmentId => [$score, $max]) {
            Mark::create(['mark_batch_id' => $batch->id, 'enrollment_id' => $enrollmentId, 'score' => $score, 'max_score' => $max]);
        }
        $batch->update(['status' => 'submitted']);
        $batch->update(['status' => 'approved']);
        $batch->publishBy($this->owner);

        return $batch->fresh();
    }

    public function test_a_subject_teacher_exporting_one_exam_sees_only_their_own_subject_column(): void
    {
        Excel::fake();
        $this->actingAs($this->mathTeacher)->get("/sections/{$this->sectionA->id}/marks-export.xlsx?exam_id={$this->midterm->id}")->assertOk();

        Excel::assertDownloaded('g1-a-midterm.xlsx', function ($export) {
            $rows = collect($export->array());
            $this->assertSame(['Student', 'Student ID', 'Math'], $rows[2], 'English (a colleague\'s subject) must never appear, even though it was also published for this exam');
            $row = $rows->firstWhere(0, 'Almaz Tesfaye');
            $this->assertSame('80%', $row[2]);

            return true;
        });
    }

    public function test_the_cumulative_export_shows_a_per_subject_weighted_average(): void
    {
        Excel::fake();
        $this->actingAs($this->mathTeacher)->get("/sections/{$this->sectionA->id}/marks-export.xlsx")->assertOk();

        Excel::assertDownloaded('g1-a-cumulative.xlsx', function ($export) {
            $rows = collect($export->array());
            $this->assertSame(['Student', 'Student ID', 'Math (avg %)'], $rows[2]);
            $row = $rows->firstWhere(0, 'Almaz Tesfaye');
            $this->assertEquals(70.0, $row[2], 'equal-weight average of 80% and 60%');

            return true;
        });
    }

    public function test_a_subject_teacher_never_gets_a_colleagues_subject_column_even_when_only_that_colleagues_subject_was_published(): void
    {
        // Math teacher asking for an exam where only English was published: the column list still only
        // ever lists THEIR OWN subjects (Math) -- never English, regardless of what got published for
        // this exam. Math shows "—" (nothing published for Math on this exam), not English's 100%.
        $englishOnlyExam = Exam::create(['school_id' => $this->school->id, 'term_id' => $this->midterm->term_id, 'name' => 'EnglishOnly', 'weight_percent' => 0]);
        $this->publish($this->english, $englishOnlyExam, $this->makeUser('teacher', $this->branchA->id, ['enter-marks']), [$this->studentA->currentEnrollment->id => [100, 100]]);

        Excel::fake();
        $this->actingAs($this->mathTeacher)->get("/sections/{$this->sectionA->id}/marks-export.xlsx?exam_id={$englishOnlyExam->id}")->assertOk();

        Excel::assertDownloaded('g1-a-englishonly.xlsx', function ($export) {
            $rows = collect($export->array());
            $this->assertSame(['Student', 'Student ID', 'Math'], $rows[2], 'only this teacher\'s own subject, never English');
            $row = $rows->firstWhere(0, 'Almaz Tesfaye');
            $this->assertSame('—', $row[2], 'nothing published for Math on this exam -- never English\'s 100% leaking into this column');

            return true;
        });
    }

    public function test_homeroom_teacher_sees_every_subject_not_just_their_own(): void
    {
        $this->sectionA->update(['class_teacher_id' => $this->mathTeacher->id]);

        Excel::fake();
        $this->actingAs($this->mathTeacher)->get("/sections/{$this->sectionA->id}/marks-export.xlsx?exam_id={$this->midterm->id}")->assertOk();

        Excel::assertDownloaded('g1-a-midterm.xlsx', function ($export) {
            $rows = collect($export->array());
            $this->assertSame(['Student', 'Student ID', 'English', 'Math'], $rows[2], 'as homeroom teacher, every subject taught in the class, alphabetically');

            return true;
        });
    }

    public function test_a_teacher_with_no_assignment_in_this_section_at_all_is_forbidden(): void
    {
        $outsider = $this->makeUser('teacher', $this->branchA->id, ['enter-marks']);

        $this->actingAs($outsider)->get("/sections/{$this->sectionA->id}/marks-export.xlsx")->assertForbidden();
    }
}
