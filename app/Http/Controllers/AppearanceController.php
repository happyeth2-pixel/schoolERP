<?php

namespace App\Http\Controllers;

use App\Support\ThemePalette;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Inertia\Response;

/**
 * Settings > Appearance: the owner picks the school's primary and secondary colours (or a ready-made
 * pair) and whether everyone sees light mode, dark mode, or chooses for themselves. Owner only -- the
 * look of the whole school is a whole-school decision, not a branch's.
 */
class AppearanceController extends Controller
{
    private function authorizeOwner(Request $request): void
    {
        $request->user()->hasRole('owner') || abort(403);
    }

    public function edit(Request $request): Response
    {
        $this->authorizeOwner($request);
        $theme = ThemePalette::forSchool($request->user()->school);

        return Inertia::render('Settings/Appearance', [
            'current' => ['primary' => $theme['primary'], 'secondary' => $theme['secondary'], 'mode' => $theme['mode']],
            'defaults' => ['primary' => ThemePalette::DEFAULT_PRIMARY, 'secondary' => ThemePalette::DEFAULT_SECONDARY],
            'presets' => collect(ThemePalette::PRESETS)->map(fn ($pair, $key) => ['key' => $key, 'primary' => $pair[0], 'secondary' => $pair[1]])->values(),
        ]);
    }

    /** The shades a pair of colours would produce, for the live preview while the owner is choosing. */
    public function preview(Request $request): \Illuminate\Http\JsonResponse
    {
        $this->authorizeOwner($request);
        $data = $request->validate([
            'primary' => ['required', 'regex:/^#[0-9A-Fa-f]{6}$/'],
            'secondary' => ['required', 'regex:/^#[0-9A-Fa-f]{6}$/'],
        ]);

        return response()->json(['vars' => ThemePalette::vars($data['primary'], $data['secondary'])]);
    }

    public function update(Request $request): RedirectResponse
    {
        $this->authorizeOwner($request);
        $data = $request->validate([
            'primary' => ['required', 'regex:/^#[0-9A-Fa-f]{6}$/'],
            'secondary' => ['required', 'regex:/^#[0-9A-Fa-f]{6}$/'],
            'mode' => ['required', Rule::in(ThemePalette::MODES)],
        ]);

        $school = $request->user()->school;
        $isDefault = strtoupper($data['primary']) === ThemePalette::DEFAULT_PRIMARY && strtoupper($data['secondary']) === ThemePalette::DEFAULT_SECONDARY;
        // School is Audited: the change (who, when, old and new colours) lands in the activity history by itself
        $school->update([
            'theme_primary' => $isDefault ? null : strtoupper($data['primary']),
            'theme_secondary' => $isDefault ? null : strtoupper($data['secondary']),
            'theme_mode' => $data['mode'],
        ]);

        return back()->with('success', __('settings.appearance_saved'));
    }
}
