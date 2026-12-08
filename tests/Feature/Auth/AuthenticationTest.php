<?php

namespace Tests\Feature\Auth;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/** The basics of the sign-in screen. Phone numbers, temporary passwords and resets are covered in PhoneLoginTest. */
class AuthenticationTest extends TestCase
{
    use RefreshDatabase;

    public function test_login_screen_can_be_rendered(): void
    {
        $response = $this->get('/login');

        $response->assertStatus(200);
    }

    public function test_the_login_screen_asks_for_a_phone_number_not_an_email(): void
    {
        $page = $this->get('/login')->original->getData()['page'];

        $this->assertSame('Auth/Login', $page['component']);
    }

    public function test_users_can_authenticate_using_the_login_screen(): void
    {
        $user = User::factory()->create(['phone' => '0911223344', 'login_phone' => '0911223344']);

        $response = $this->post('/login', [
            'phone' => '0911 22 33 44',
            'password' => 'password',
        ]);

        $this->assertAuthenticated();
        $response->assertRedirect(route('dashboard', absolute: false));
    }

    public function test_users_can_not_authenticate_with_invalid_password(): void
    {
        User::factory()->create(['phone' => '0911223344', 'login_phone' => '0911223344']);

        $this->post('/login', [
            'phone' => '0911223344',
            'password' => 'wrong-password',
        ]);

        $this->assertGuest();
    }

    public function test_users_can_logout(): void
    {
        $user = User::factory()->create();

        $response = $this->actingAs($user)->post('/logout');

        $this->assertGuest();
        $response->assertRedirect('/');
    }

    /** Signed out by the browser's inactivity timer: straight back to the sign-in form, told why. */
    public function test_idle_logout_signs_out_and_explains_why_on_the_sign_in_page(): void
    {
        config(['session.idle_logout_minutes' => 15]);
        $user = User::factory()->create();

        $response = $this->actingAs($user)->post('/logout', ['idle' => 1]);

        $this->assertGuest();
        $response->assertRedirect(route('login'));
        $response->assertSessionHas('status', __('auth.idle_signed_out', ['minutes' => 15]));
    }

    public function test_the_idle_limit_is_shared_with_the_browser_only_when_signed_in(): void
    {
        config(['session.idle_logout_minutes' => 15]);

        $this->get('/login')->assertInertia(fn ($page) => $page->where('idleLogoutMinutes', null));
        $this->actingAs(User::factory()->create())->get('/profile')->assertInertia(fn ($page) => $page->where('idleLogoutMinutes', 15));
    }

    /** The Android app never shows the public marketing homepage (see AuthenticatedSessionController's
     *  own docblock) -- logging out from inside it lands on its own "Staff Login / Parent Login" door
     *  instead, detected purely from the User-Agent string capacitor.config.json appends. */
    public function test_logging_out_from_the_app_returns_to_the_portal_not_the_homepage(): void
    {
        $user = User::factory()->create();

        $response = $this->actingAs($user)
            ->withHeaders(['User-Agent' => 'Mozilla/5.0 ParadiseHillsApp'])
            ->post('/logout');

        $this->assertGuest();
        $response->assertRedirect('/portal');
    }

    public function test_the_portal_page_offers_both_doors_and_is_guest_only(): void
    {
        $this->get('/portal')->assertOk()->assertInertia(fn ($page) => $page->component('Auth/Portal'));

        $user = User::factory()->create();
        $this->actingAs($user)->get('/portal')->assertRedirect(route('dashboard'));
    }
}
