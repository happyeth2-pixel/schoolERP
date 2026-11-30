<?php

namespace Tests\Feature\Auth;

use App\Models\AuditLog;
use App\Models\SecurityEvent;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\Concerns\BuildsSchool;
use Tests\TestCase;

/**
 * Production-readiness audit: RequiredPasswordChangeController::update() claims (in its own code
 * comment) to sign out every OTHER place this account was signed in with the temporary password once
 * it's replaced -- distinct from StaffController's admin-issued-reset path (already covered by
 * StaffLifecycleTest). That claim had never actually been exercised by a test.
 */
class RequiredPasswordChangeTest extends TestCase
{
    use BuildsSchool;
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->buildSchool();
    }

    private function tempPasswordUser()
    {
        $u = $this->makeUser('teacher', $this->branchA->id);
        $u->forceFill(['must_change_password' => true])->save();

        return $u->fresh();
    }

    public function test_someone_without_the_flag_is_simply_sent_to_the_dashboard(): void
    {
        $u = $this->makeUser('teacher', $this->branchA->id);

        $this->actingAs($u)->get('/password/change')->assertRedirect(route('dashboard'));
        $this->actingAs($u)->put('/password/change', [
            'current_password' => 'x', 'password' => 'NewPassw0rd1', 'password_confirmation' => 'NewPassw0rd1',
        ])->assertRedirect(route('dashboard'));
    }

    public function test_replacing_the_temporary_password_clears_the_flag_and_is_logged(): void
    {
        $u = $this->tempPasswordUser();

        $this->actingAs($u)->put('/password/change', [
            'current_password' => 'x', 'password' => 'NewPassw0rd1', 'password_confirmation' => 'NewPassw0rd1',
        ])->assertSessionHasNoErrors()->assertRedirect(route('dashboard'));

        $this->assertFalse($u->fresh()->must_change_password);
        $this->assertTrue(\Illuminate\Support\Facades\Hash::check('NewPassw0rd1', $u->fresh()->password));
        $this->assertNotNull(AuditLog::where('action', 'account.password_changed')->where('user_id', $u->id)->first());
        $this->assertNotNull(SecurityEvent::where('event', 'password_changed')->where('user_id', $u->id)->first());
    }

    public function test_it_rejects_a_new_password_identical_to_the_current_one(): void
    {
        $u = $this->tempPasswordUser();

        $this->actingAs($u)->put('/password/change', [
            'current_password' => 'x', 'password' => 'x', 'password_confirmation' => 'x',
        ])->assertSessionHasErrors('password');
    }

    public function test_replacing_it_signs_out_every_other_open_session_but_keeps_this_one(): void
    {
        config(['session.driver' => 'database', 'session.table' => 'sessions']);
        $u = $this->tempPasswordUser();

        DB::table('sessions')->insert([
            'id' => 'other-browser-session', 'user_id' => $u->id,
            'ip_address' => '127.0.0.1', 'user_agent' => 'other-device', 'payload' => '', 'last_activity' => time(),
        ]);
        $other = $this->makeUser('teacher', $this->branchA->id);
        DB::table('sessions')->insert([
            'id' => 'unrelated-persons-session', 'user_id' => $other->id,
            'ip_address' => '127.0.0.1', 'user_agent' => 'x', 'payload' => '', 'last_activity' => time(),
        ]);

        $this->actingAs($u)->put('/password/change', [
            'current_password' => 'x', 'password' => 'NewPassw0rd1', 'password_confirmation' => 'NewPassw0rd1',
        ])->assertSessionHasNoErrors();

        $this->assertFalse(DB::table('sessions')->where('id', 'other-browser-session')->exists(), 'the other browser session for this same account is gone');
        $this->assertTrue(DB::table('sessions')->where('id', 'unrelated-persons-session')->exists(), 'nobody else is signed out');
    }
}
