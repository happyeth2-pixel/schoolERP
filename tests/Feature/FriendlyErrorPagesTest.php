<?php

namespace Tests\Feature;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\BuildsSchool;
use Tests\TestCase;

/**
 * Production-readiness audit finding: this app is 100% Inertia, but a 403/404/419/500 previously
 * fell through to Laravel's own bare default error view instead of this product's plain-language
 * design. `bootstrap/app.php` now renders a shared `Error` Inertia page for these statuses --
 * skipped when APP_DEBUG is on, so local development still sees the real exception.
 */
class FriendlyErrorPagesTest extends TestCase
{
    use BuildsSchool;
    use RefreshDatabase;

    private function expiringRoute(): void
    {
        \Illuminate\Support\Facades\Route::middleware('web')->post('/__expired-form', fn () => throw new \Illuminate\Session\TokenMismatchException('CSRF token mismatch.'));
    }

    public function test_an_expired_form_takes_a_signed_in_person_back_with_a_try_again_note_even_in_debug(): void
    {
        config(['app.debug' => true]);
        $this->buildSchool();
        $this->expiringRoute();
        $user = $this->makeUser('teacher', $this->branchA->id);

        $this->actingAs($user)->from('/students')->post('/__expired-form')
            ->assertRedirect('/students')->assertSessionHas('warning', __('auth.page_expired'));
    }

    public function test_an_expired_form_with_no_session_goes_to_the_login_page(): void
    {
        $this->expiringRoute();

        $this->from('/login')->post('/__expired-form')->assertRedirect(route('login'))->assertSessionHas('status', __('auth.page_expired'));
        // background (JSON) calls keep the plain 419 so their own code can react
        $this->postJson('/__expired-form')->assertStatus(419);
    }

    public function test_a_route_that_does_not_exist_renders_the_friendly_error_page(): void
    {
        config(['app.debug' => false]); // a real production deployment always has this off

        $response = $this->get('/this-route-does-not-exist-anywhere');

        $response->assertNotFound();
        $response->assertInertia(fn ($page) => $page->component('Error')->where('status', 404));
    }

    public function test_a_forbidden_action_renders_the_friendly_error_page(): void
    {
        config(['app.debug' => false]);
        $this->buildSchool();
        $teacher = $this->makeUser('teacher', $this->branchA->id, []);

        // a teacher holds no manage-staff permission at all
        $response = $this->actingAs($teacher)->get('/staff');

        $response->assertForbidden();
        $response->assertInertia(fn ($page) => $page->component('Error')->where('status', 403));
    }

    /**
     * Production-readiness audit: a pasted third-party checklist of "professionally handled" status
     * codes flagged 400/405/413 among others. Checked each against this app for real rather than
     * assuming: 422 is deliberately NOT here (Inertia's own form-error flow already handles it, and a
     * full-page swap would break every validated form in the app); 401 never actually occurs for a real
     * user (the auth middleware redirects to /login instead, even for an Inertia-flagged request,
     * confirmed live); 409 is never produced anywhere in this codebase; 408/502/504 are reverse-proxy-
     * level concerns Laravel never sees. 400/405/413, though, are all real and reachable: a malformed
     * URL, an existing "no destroy route" pattern, and an oversized upload, respectively -- each
     * previously fell through to Laravel's bare default view exactly like 403/404/419/429/500/503 did
     * before the original fix below.
     */
    public function test_a_malformed_url_renders_the_friendly_400_page(): void
    {
        config(['app.debug' => false]);

        // %ff is not a valid standalone UTF-8 byte once decoded -- the real, documented trigger for
        // Illuminate\Http\Middleware\ValidatePathEncoding's MalformedUrlException (400).
        $response = $this->get('/some-page-%ff');

        $response->assertStatus(400);
        $response->assertInertia(fn ($page) => $page->component('Error')->where('status', 400));
    }

    public function test_a_route_with_no_matching_http_verb_renders_the_friendly_405_page(): void
    {
        config(['app.debug' => false]);

        // There is deliberately no DELETE route for a discipline incident (see DisciplineIncidentTest) --
        // the real, existing trigger for MethodNotAllowedHttpException (405), same one that pattern
        // already relies on elsewhere, just now rendered through this app's own page instead of Laravel's.
        $response = $this->delete('/discipline/1');

        $response->assertStatus(405);
        $response->assertInertia(fn ($page) => $page->component('Error')->where('status', 405));
    }

    public function test_an_oversized_upload_renders_the_friendly_413_page(): void
    {
        config(['app.debug' => false]);

        // Illuminate\Http\Middleware\ValidatePostSize checks Content-Length against post_max_size
        // before the body is even read -- the real, already-correct trigger for PostTooLargeException
        // (413); this only adds the friendly page on top of behavior that already worked.
        $response = $this->call('POST', '/profile/photo', [], [], [], ['CONTENT_LENGTH' => 999999999999]);

        $response->assertStatus(413);
        $response->assertInertia(fn ($page) => $page->component('Error')->where('status', 413));
    }

    public function test_the_friendly_page_is_skipped_when_debug_mode_is_on(): void
    {
        config(['app.debug' => true]);

        $response = $this->get('/this-route-does-not-exist-anywhere');

        $response->assertNotFound();
        // Laravel's own raw debug error view, not this app's Inertia page -- confirmed by the
        // ABSENCE of the Inertia response header this product's own Error page would always carry.
        $response->assertHeaderMissing('X-Inertia');
    }
}
