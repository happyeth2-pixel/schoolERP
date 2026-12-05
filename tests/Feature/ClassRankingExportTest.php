<?php

namespace Tests\Feature;

use App\Models\Exam;
use App\Models\Mark;
use App\Models\MarkBatch;
use App\Models\Subject;
use App\Models\Term;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Maatwebsite\Excel\Facades\Excel;
use Tests\Concerns\BuildsSchool;
use Tests\TestCase;

/**
 * The principal/owner-facing "Export to Excel" button on the Class Ranking screen
 * (ClassRankingController::exportExcel): by default the whole term's combined ranking (unchanged,
 * locked in here for the first time -- it had no prior test coverage at all), or, with ?exam_id=,
 * one specific exam's raw scores across every subject instead of an average.
 */
class ClassRankingExportTest extends TestCase
{
    use BuildsSchool;
    use RefreshDatabase;

    private Subject $math;

    private Subject $english;

    private Exam $midterm;

    private Exam $final;

    protected function setUp(): void
    {
        parent::setUp();
        $this->buildSchool();

        $this->math = Subject::create(['school_id' => $this->school->id, 'name' => 'Math', 'code' => 'MTH']);
        $this->english = Subject::create(['school_id' => $this->school->id, 'name' => 'English', 'code' => 'ENG']);
        $term = Term::create(['academic_year_id' => $this->year->id, 'name' => 'T1', 'start_date' => '2026-09-01', 'end_date' => '2026-12-20']);
        $this->midterm = Exam::create(['school_id' => $this->school->id, 'term_id' => $term->id, 'name' => 'Midterm', 'weight_percent' => 50]);
        $this->final = Exam::create(['school_id' => $this->school->id, 'term_id' => $term->id, 'name' => 'Final', 'weight_percent' => 50]);

        $teacher = $this->makeUser('teacher', $this->branchA->id, ['enter-marks']);
        $enrollment = $this->studentA->currentEnrollment;

        // Published Math/Midterm (80%) and Math/Final (60%); English/Midterm left unpublished on purpose,
        // so it must never appear as a column in the single-exam export for that exam.
        $this->publish($this->math, $this->midterm, $teacher, [$enrollment->id => [80, 100]]);
        $this->publish($this->math, $this->final, $teacher, [$enrollment->id => [60, 100]]);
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

    public function test_the_default_export_is_the_overall_ranking_same_as_before(): void
    {
        Excel::fake();
        $this->actingAs($this->owner)->get("/sections/{$this->sectionA->id}/ranking.xlsx")->assertOk();

        Excel::assertDownloaded('g1-a-ranking.xlsx', function ($export) {
            $rows = collect($export->array());
            $this->assertSame(['Rank', 'Student', 'Student ID', 'Average (%)', 'Status', 'Missing / Notes'], $rows[2]);
            $studentRow = $rows->firstWhere(1, 'Almaz Tesfaye');
            $this->assertNotNull($studentRow, 'the student is listed');
            $this->assertEquals(70.0, $studentRow[3], 'weighted average of 80% and 60% at equal weight');

            return true;
        });
    }

    public function test_exam_id_switches_to_that_exams_raw_scores_only(): void
    {
        Excel::fake();
        $this->actingAs($this->owner)->get("/sections/{$this->sectionA->id}/ranking.xlsx?exam_id={$this->midterm->id}")->assertOk();

        Excel::assertDownloaded('g1-a-midterm.xlsx', function ($export) {
            $rows = collect($export->array());
            $this->assertSame(['Student', 'Student ID', 'Math'], $rows[2], 'only Math is published for the Midterm -- English must not appear as a column');
            $studentRow = $rows->firstWhere(0, 'Almaz Tesfaye');
            $this->assertSame('80%', $studentRow[2]);

            return true;
        });
    }

    public function test_unpublished_batch_shows_as_a_dash_not_zero(): void
    {
        // A second student with no Math mark row at all for the Midterm batch.
        $second = $this->makeStudent($this->branchA, $this->sectionA, 'Second', 'STU-A2');

        Excel::fake();
        $this->actingAs($this->owner)->get("/sections/{$this->sectionA->id}/ranking.xlsx?exam_id={$this->midterm->id}");

        Excel::assertDownloaded('g1-a-midterm.xlsx', function ($export) use ($second) {
            $rows = collect($export->array());
            $row = $rows->firstWhere(0, $second->fullName());
            $this->assertSame('—', $row[2], 'no mark row recorded -- never silently shown as a zero');

            return true;
        });
    }

    public function test_a_plain_teacher_with_no_role_in_this_class_cannot_export(): void
    {
        $outsider = $this->makeUser('teacher', $this->branchA->id, ['enter-marks']);

        $this->actingAs($outsider)->get("/sections/{$this->sectionA->id}/ranking.xlsx")->assertForbidden();
    }
}
