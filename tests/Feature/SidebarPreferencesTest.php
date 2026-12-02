<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/**
 * Which sidebar items/sections an account has chosen to hide (see AuthenticatedLayout.jsx's
 * "Customize the menu" mode) -- an account-level preference, so it is saved on the user row itself
 * rather than in localStorage, and must follow the person to a new device or browser.
 */
class SidebarPreferencesTest extends TestCase
{
    use RefreshDatabase;

    public function test_defaults_to_empty_for_a_new_account(): void
    {
        $user = User::factory()->create();

        $this->assertSame([], $user->sidebar_hidden_items ?? []);
        $this->assertSame([], $user->sidebar_hidden_sections ?? []);
    }

    public function test_hidden_items_and_sections_are_saved_to_the_account(): void
    {
        $user = User::factory()->create();

        $response = $this->actingAs($user)->post('/profile/sidebar-preferences', [
            'hidden_items' => ['staff.index', 'library.index'],
            'hidden_sections' => ['finance'],
        ]);

        $response->assertSessionHasNoErrors()->assertRedirect();

        $user->refresh();
        $this->assertSame(['staff.index', 'library.index'], $user->sidebar_hidden_items);
        $this->assertSame(['finance'], $user->sidebar_hidden_sections);
    }

    public function test_re_saving_overwrites_rather_than_merges(): void
    {
        $user = User::factory()->create(['sidebar_hidden_items' => ['staff.index'], 'sidebar_hidden_sections' => ['finance']]);

        $this->actingAs($user)->post('/profile/sidebar-preferences', [
            'hidden_items' => ['library.index'],
            'hidden_sections' => [],
        ]);

        $user->refresh();
        $this->assertSame(['library.index'], $user->sidebar_hidden_items);
        $this->assertSame([], $user->sidebar_hidden_sections);
    }

    public function test_duplicate_values_are_de_duplicated(): void
    {
        $user = User::factory()->create();

        $this->actingAs($user)->post('/profile/sidebar-preferences', [
            'hidden_items' => ['staff.index', 'staff.index'],
            'hidden_sections' => [],
        ]);

        $user->refresh();
        $this->assertSame(['staff.index'], $user->sidebar_hidden_items);
    }

    public function test_non_array_values_are_rejected(): void
    {
        $user = User::factory()->create();

        $response = $this->actingAs($user)->post('/profile/sidebar-preferences', [
            'hidden_items' => 'staff.index',
            'hidden_sections' => [],
        ]);

        $response->assertSessionHasErrors('hidden_items');
    }

    public function test_non_string_entries_are_rejected(): void
    {
        $user = User::factory()->create();

        $response = $this->actingAs($user)->post('/profile/sidebar-preferences', [
            'hidden_items' => [['nested' => 'array']],
            'hidden_sections' => [],
        ]);

        $response->assertSessionHasErrors('hidden_items.0');
    }

    public function test_guests_cannot_save_preferences(): void
    {
        $response = $this->post('/profile/sidebar-preferences', [
            'hidden_items' => [],
            'hidden_sections' => [],
        ]);

        $response->assertRedirect('/login');
    }

    public function test_one_accounts_preferences_never_leak_to_another(): void
    {
        $owner = User::factory()->create(['sidebar_hidden_items' => ['staff.index']]);
        $other = User::factory()->create();

        $this->assertNull($other->fresh()->sidebar_hidden_items);
        $this->assertSame(['staff.index'], $owner->fresh()->sidebar_hidden_items);
    }
}
