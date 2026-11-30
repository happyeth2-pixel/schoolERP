<?php

namespace Tests\Feature;

use App\Models\PaymentAccount;
use App\Models\School;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\BuildsSchool;
use Tests\TestCase;

/**
 * Production-readiness audit: BranchController, PaymentAccountController and CertificateController all
 * had zero dedicated test coverage. A read of their authorization code found it correct (unlike
 * TopStudentsController, see TopStudentsTest) -- these tests lock that in against regression rather
 * than fixing anything.
 */
class BranchAndSettingsScopingTest extends TestCase
{
    use BuildsSchool;
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->buildSchool();
    }

    // ------------------------------------------------------------------ BranchController

    public function test_manage_branches_is_required_to_view_or_write(): void
    {
        $admin = $this->makeUser('branch_admin', $this->branchA->id, []);

        $this->actingAs($admin)->get('/branches')->assertForbidden();
        $this->actingAs($admin)->post('/branches', ['name' => 'New', 'code' => 'NEW'])->assertForbidden();
    }

    public function test_a_branch_cannot_be_updated_from_a_different_school(): void
    {
        $otherSchool = School::create(['name' => 'Other', 'code' => 'OTH'.\Illuminate\Support\Str::random(3)]);
        $outsider = \App\Models\User::create([
            'school_id' => $otherSchool->id, 'name' => 'Outsider', 'email' => \Illuminate\Support\Str::random(8).'@t.test',
            'password' => 'x', 'status' => 'active', 'email_verified_at' => now(),
        ]);
        $outsider->assignTier('owner');

        $this->actingAs($outsider)->patch("/branches/{$this->branchA->id}", ['name' => 'Hijacked', 'code' => 'HJ'])
            ->assertForbidden();

        $this->assertNotSame('Hijacked', $this->branchA->fresh()->name);
    }

    public function test_a_holder_of_manage_branches_can_add_and_rename_a_branch(): void
    {
        $admin = $this->makeUser('branch_admin', $this->branchA->id, ['manage-branches']);

        $this->actingAs($admin)->post('/branches', ['name' => 'West Campus', 'code' => 'WEST'])->assertSessionHasNoErrors();
        $branch = \App\Models\Branch::where('code', 'WEST')->firstOrFail();
        $this->assertSame($this->school->id, $branch->school_id);

        $this->actingAs($admin)->patch("/branches/{$branch->id}", ['name' => 'West Campus Renamed', 'code' => 'WEST'])
            ->assertSessionHasNoErrors();
        $this->assertSame('West Campus Renamed', $branch->fresh()->name);
    }

    // ------------------------------------------------------------------ PaymentAccountController

    public function test_manage_school_settings_is_required(): void
    {
        $admin = $this->makeUser('branch_admin', $this->branchA->id, []);

        $this->actingAs($admin)->post('/settings/payment-accounts', ['display_name' => 'Cash Office'])->assertForbidden();
    }

    public function test_a_branch_scoped_admin_can_only_create_accounts_for_their_own_branch_even_if_they_ask_for_another(): void
    {
        $adminA = $this->makeUser('branch_admin', $this->branchA->id, ['manage-school-settings']);

        $this->actingAs($adminA)->post('/settings/payment-accounts', [
            'display_name' => 'Branch A Cash', 'branch_id' => $this->branchB->id,
        ])->assertSessionHasNoErrors();

        $account = PaymentAccount::where('display_name', 'Branch A Cash')->firstOrFail();
        $this->assertSame($this->branchA->id, $account->branch_id, 'a branch-scoped admin can never create an account for another branch, no matter what branch_id they submit');
    }

    public function test_an_org_wide_owner_can_create_a_school_wide_or_specific_branch_account(): void
    {
        $this->actingAs($this->owner)->post('/settings/payment-accounts', ['display_name' => 'School-wide'])
            ->assertSessionHasNoErrors();
        $this->assertNull(PaymentAccount::where('display_name', 'School-wide')->firstOrFail()->branch_id);

        $this->actingAs($this->owner)->post('/settings/payment-accounts', [
            'display_name' => 'For Branch B', 'branch_id' => $this->branchB->id,
        ])->assertSessionHasNoErrors();
        $this->assertSame($this->branchB->id, PaymentAccount::where('display_name', 'For Branch B')->firstOrFail()->branch_id);
    }

    public function test_a_branch_admin_cannot_delete_another_branchs_or_a_school_wide_account(): void
    {
        $schoolWide = PaymentAccount::create(['school_id' => $this->school->id, 'branch_id' => null, 'display_name' => 'School-wide']);
        $accountB = PaymentAccount::create(['school_id' => $this->school->id, 'branch_id' => $this->branchB->id, 'display_name' => 'Branch B']);

        $adminA = $this->makeUser('branch_admin', $this->branchA->id, ['manage-school-settings']);

        $this->actingAs($adminA)->delete("/settings/payment-accounts/{$schoolWide->id}")->assertForbidden();
        $this->actingAs($adminA)->delete("/settings/payment-accounts/{$accountB->id}")->assertForbidden();
        $this->assertNotSoftDeleted($schoolWide);
        $this->assertNotSoftDeleted($accountB);
    }

    public function test_an_account_cannot_be_deleted_from_a_different_school(): void
    {
        $otherSchool = School::create(['name' => 'Other', 'code' => 'OTH'.\Illuminate\Support\Str::random(3)]);
        $account = PaymentAccount::create(['school_id' => $otherSchool->id, 'display_name' => 'Theirs']);

        $this->actingAs($this->owner)->delete("/settings/payment-accounts/{$account->id}")->assertForbidden();
        $this->assertNotSoftDeleted($account);
    }

    // ------------------------------------------------------------------ CertificateController

    public function test_certificate_generation_requires_publish_results_or_owner_and_is_branch_scoped(): void
    {
        $teacher = $this->makeUser('teacher', $this->branchA->id, []);
        $this->actingAs($teacher)->get("/sections/{$this->sectionA->id}/certificates.pdf")->assertForbidden();

        $adminB = $this->makeUser('branch_admin', $this->branchB->id, ['publish-results']);
        $this->actingAs($adminB)->get("/sections/{$this->sectionA->id}/certificates.pdf")->assertForbidden();
    }

    public function test_a_student_certificate_requires_viewrecords_and_being_ranked_top_three(): void
    {
        $this->actingAs($this->owner)->get("/students/{$this->studentA->id}/certificate.pdf")
            ->assertStatus(422); // no published rank yet -- correctly refused, not a blank/forged certificate

        $outsiderAdmin = $this->makeUser('branch_admin', $this->branchB->id, []);
        $this->actingAs($outsiderAdmin)->get("/students/{$this->studentA->id}/certificate.pdf")->assertForbidden();
    }
}
