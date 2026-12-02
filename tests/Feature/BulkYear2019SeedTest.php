<?php

namespace Tests\Feature;

use App\Models\Student;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\BuildsSchool;
use Tests\TestCase;

/**
 * seed:bulk-2019ec -- the boot-time, env-var-gated command that seeds the Ethiopian 2019 E.C.
 * academic year on Render, where there is no Shell or one-off Jobs access to run
 * `php artisan db:seed --class=...` by hand.
 */
class BulkYear2019SeedTest extends TestCase
{
    use BuildsSchool;
    use RefreshDatabase;

    public function test_it_does_nothing_when_the_env_var_is_not_set(): void
    {
        $this->buildSchool();
        putenv('SEED_BULK_2019EC');

        $this->artisan('seed:bulk-2019ec')->assertExitCode(0);

        $this->assertSame(0, Student::where('student_id_number', 'like', 'STU-2019EC-%')->count());
    }

    public function test_it_seeds_120_students_when_the_env_var_is_set(): void
    {
        $this->buildSchool();
        putenv('SEED_BULK_2019EC=1');

        $this->artisan('seed:bulk-2019ec')->assertExitCode(0);

        $this->assertSame(120, Student::where('student_id_number', 'like', 'STU-2019EC-%')->count());

        putenv('SEED_BULK_2019EC');
    }
}
