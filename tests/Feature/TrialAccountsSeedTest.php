<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Tests\Concerns\BuildsSchool;
use Tests\TestCase;

/** php artisan trial:seed -- one known-password account per actor tier, for handing a live trial to
 * real people without hunting through deploy logs for random generated passwords. */
class TrialAccountsSeedTest extends TestCase
{
    use BuildsSchool;
    use RefreshDatabase;

    public function test_it_does_nothing_when_trial_password_is_not_set(): void
    {
        $this->buildSchool();
        putenv('TRIAL_PASSWORD');

        $this->artisan('trial:seed')->assertExitCode(0);

        $this->assertDatabaseMissing('users', ['email' => 'trial.owner@paradisehills.test']);
    }

    public function test_it_creates_one_working_account_per_role_when_set(): void
    {
        $this->buildSchool();
        putenv('TRIAL_PASSWORD=SomeTrialPass9');

        $this->artisan('trial:seed')->assertExitCode(0);

        $emailSlugs = ['owner' => 'owner', 'branch_admin' => 'admin', 'teacher' => 'teacher', 'accountant' => 'accountant', 'parent' => 'parent', 'auditor' => 'auditor'];
        foreach ($emailSlugs as $role => $slug) {
            $user = User::where('email', "trial.{$slug}@paradisehills.test")->first();
            $this->assertNotNull($user, "missing {$role}");
            $this->assertTrue($user->hasRole($role));
            $this->assertTrue(Hash::check('SomeTrialPass9', $user->password));
            $this->assertFalse((bool) $user->must_change_password);
            $this->assertSame('active', $user->status);
        }

        $parent = User::where('email', 'trial.parent@paradisehills.test')->first();
        $this->assertSame(1, $parent->children()->count());

        putenv('TRIAL_PASSWORD');
    }

    public function test_re_running_with_a_new_password_updates_the_existing_accounts(): void
    {
        $this->buildSchool();
        putenv('TRIAL_PASSWORD=FirstPassword1');
        $this->artisan('trial:seed');

        putenv('TRIAL_PASSWORD=SecondPassword2');
        $this->artisan('trial:seed')->assertExitCode(0);

        $owner = User::where('email', 'trial.owner@paradisehills.test')->first();
        $this->assertTrue(Hash::check('SecondPassword2', $owner->password));
        $this->assertSame(1, User::where('email', 'trial.owner@paradisehills.test')->count(), 'no duplicate created');

        putenv('TRIAL_PASSWORD');
    }

    /**
     * Production bug, reproduced from a real Render deploy log (2026-11-30): on a redeploy, trial:seed
     * threw SQLSTATE[23505] "duplicate key value violates unique constraint users_login_phone_unique"
     * instead of the clean, idempotent re-run its own docblock promises. Root cause: User::firstOrNew()
     * only keys on email -- login_phone has its OWN independent unique constraint, so any existing row
     * (from an earlier deploy, a renamed seed convention, or a manual duplicate) that already holds a
     * trial account's phone number under a DIFFERENT email causes a blind INSERT to collide. The
     * Dockerfile's `|| true` wrapper kept this from taking down the whole deploy, but it was still a
     * real, logged, Sentry-worthy exception on every single redeploy from that point on.
     */
    public function test_re_running_never_throws_even_if_a_different_row_already_holds_the_phone_number(): void
    {
        $this->buildSchool();

        // Simulates the real-world drift: some other row -- not this seed's own email -- already has
        // the phone number trial:seed is about to assign to the owner account.
        User::create([
            'school_id' => $this->school->id, 'email' => 'leftover.row@paradisehills.test',
            'name' => 'Leftover Row', 'login_phone' => '+251911900001', 'password' => 'x',
            'status' => 'active', 'email_verified_at' => now(),
        ]);

        putenv('TRIAL_PASSWORD=SomePass123');
        $exitCode = $this->artisan('trial:seed')->run();

        $this->assertSame(0, $exitCode, 'must not throw -- the whole point of this command being idempotent');
        $owner = User::where('email', 'trial.owner@paradisehills.test')->first();
        $this->assertNotNull($owner, 'the owner account still gets created/reused correctly');
        $this->assertSame('+251911900001', $owner->fresh()->login_phone);

        putenv('TRIAL_PASSWORD');
    }
}
