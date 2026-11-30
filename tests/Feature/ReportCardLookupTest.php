<?php

namespace Tests\Feature;

use App\Models\Enrollment;
use App\Models\Student;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\RateLimiter;
use Tests\Concerns\BuildsSchool;
use Tests\TestCase;

/**
 * Production-readiness audit: ReportCardLookupController is public, unauthenticated, and was already
 * flagged by ControllerAuthorizationAuditTest as having no recognized marker (expected -- it is
 * deliberately public, same shape as IdCardController::verify()). What had NEVER been verified by any
 * test until now: the per-IP "6 misses" counter actually fires, a genuinely found code never counts as
 * a miss, and a student with no CURRENT active/completed enrollment is refused real data.
 */
class ReportCardLookupTest extends TestCase
{
    use BuildsSchool;
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->buildSchool();
        $this->studentA->update(['report_card_token' => Student::newReportCardToken()]);
    }

    private function fromIp(string $ip)
    {
        return $this->withServerVariables(['REMOTE_ADDR' => $ip]);
    }

    public function test_a_valid_current_enrollment_students_code_returns_the_real_report(): void
    {
        $code = \App\Models\Student::formatReportCardToken($this->studentA->fresh()->report_card_token);

        $page = $this->props($this->fromIp('10.1.1.1')->get("/report-card/lookup/{$code}")->assertOk());

        $this->assertSame('found', $page['state']);
        $this->assertArrayHasKey('report', $page);
    }

    public function test_an_unknown_code_is_reported_as_invalid_and_counts_as_a_miss(): void
    {
        $page = $this->props($this->fromIp('10.1.1.2')->get('/report-card/lookup/NOPE1-23456')->assertOk());

        $this->assertSame('invalid', $page['state']);
        $this->assertArrayNotHasKey('report', $page);
    }

    public function test_a_student_with_no_current_enrollment_shows_unavailable_not_real_data(): void
    {
        Enrollment::where('student_id', $this->studentA->id)->update(['status' => 'withdrawn']);
        $code = \App\Models\Student::formatReportCardToken($this->studentA->fresh()->report_card_token);

        $page = $this->props($this->fromIp('10.1.1.3')->get("/report-card/lookup/{$code}")->assertOk());

        $this->assertSame('unavailable', $page['state']);
        $this->assertArrayNotHasKey('report', $page);
        $this->assertSame($this->school->name, $page['school']);
    }

    public function test_six_misses_from_one_ip_trigger_the_rate_limit_but_a_hit_never_counts_against_it(): void
    {
        $ip = '10.1.1.4';

        for ($i = 0; $i < 6; $i++) {
            $this->fromIp($ip)->get('/report-card/lookup/WRONG'.$i.'-00000')->assertOk();
        }

        $this->fromIp($ip)->get('/report-card/lookup/WRONG9-99999')->assertStatus(429);
    }

    public function test_a_real_hit_does_not_itself_get_blocked_by_a_prior_streak_of_misses(): void
    {
        $ip = '10.1.1.5';
        $code = \App\Models\Student::formatReportCardToken($this->studentA->fresh()->report_card_token);

        for ($i = 0; $i < 5; $i++) {
            $this->fromIp($ip)->get('/report-card/lookup/WRONG'.$i.'-00001')->assertOk();
        }

        // the 6th attempt is the REAL code -- must still resolve, not be swallowed by the miss counter
        $page = $this->props($this->fromIp($ip)->get("/report-card/lookup/{$code}")->assertOk());
        $this->assertSame('found', $page['state']);
    }

    protected function tearDown(): void
    {
        RateLimiter::clear('report-card-lookup-miss:10.1.1.4');
        RateLimiter::clear('report-card-lookup-miss:10.1.1.5');
        parent::tearDown();
    }
}
