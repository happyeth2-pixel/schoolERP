<?php

namespace Tests\Feature;

use App\Models\School;
use App\Models\User;
use App\Support\ThemePalette;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\BuildsSchool;
use Tests\TestCase;

/** Settings > Appearance: the owner's school colours and light/dark rule. */
class AppearanceSettingsTest extends TestCase
{
    use BuildsSchool;
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->buildSchool();
    }

    public function test_only_the_owner_can_open_or_change_the_colours(): void
    {
        $admin = $this->makeUser('branch_admin', $this->branchA->id, ['manage-school-settings']);

        $this->actingAs($admin)->get('/settings/appearance')->assertForbidden();
        $this->actingAs($admin)->patch('/settings/appearance', ['primary' => '#1D4ED8', 'secondary' => '#F59E0B', 'mode' => 'dark'])->assertForbidden();
        $this->actingAs($admin)->postJson('/settings/appearance/preview', ['primary' => '#1D4ED8', 'secondary' => '#F59E0B'])->assertForbidden();
        $this->assertNull($this->school->fresh()->theme_primary);

        $this->actingAs($this->owner)->get('/settings/appearance')->assertOk();
    }

    public function test_the_owner_saves_colours_and_everyone_gets_them(): void
    {
        $this->actingAs($this->owner)
            ->patch('/settings/appearance', ['primary' => '#1d4ed8', 'secondary' => '#F59E0B', 'mode' => 'dark'])
            ->assertSessionHasNoErrors();

        $school = $this->school->fresh();
        $this->assertSame('#1D4ED8', $school->theme_primary);
        $this->assertSame('dark', $school->theme_mode);

        $teacher = $this->makeUser('teacher', $this->branchA->id, []);
        $this->actingAs($teacher)->get('/dashboard')->assertInertia(fn ($page) => $page
            ->where('theme.primary', '#1D4ED8')
            ->where('theme.mode', 'dark')
            ->where('theme.vars.--c-brand-700', '29 78 216'));

        // the change is in the activity history
        $this->assertDatabaseHas('audit_logs', ['auditable_type' => School::class, 'auditable_id' => $school->id]);
    }

    public function test_bad_values_are_refused(): void
    {
        $this->actingAs($this->owner)
            ->patch('/settings/appearance', ['primary' => 'red', 'secondary' => '#F59E0B', 'mode' => 'sometimes'])
            ->assertSessionHasErrors(['primary', 'mode']);
        $this->assertNull($this->school->fresh()->theme_primary);
    }

    public function test_choosing_the_original_colours_clears_the_custom_ones(): void
    {
        $this->school->update(['theme_primary' => '#1D4ED8', 'theme_secondary' => '#F59E0B']);

        $this->actingAs($this->owner)->patch('/settings/appearance', [
            'primary' => ThemePalette::DEFAULT_PRIMARY, 'secondary' => ThemePalette::DEFAULT_SECONDARY, 'mode' => 'user',
        ])->assertSessionHasNoErrors();

        $this->assertNull($this->school->fresh()->theme_primary);
    }

    public function test_a_too_light_main_colour_is_darkened_so_white_text_stays_readable(): void
    {
        $theme = ThemePalette::forSchool(new School(['theme_primary' => '#FDE68A', 'theme_secondary' => '#FDE68A']));
        [$r, $g, $b] = array_map('intval', explode(' ', $theme['vars']['--c-brand-700']));
        $hex = sprintf('#%02X%02X%02X', $r, $g, $b);

        $this->assertGreaterThanOrEqual(4.5, ThemePalette::contrastWithWhite($hex));
        // and the default theme is exactly the original forest/brass
        $this->assertSame('20 54 40', ThemePalette::forSchool(null)['vars']['--c-brand-700']);
    }
}
