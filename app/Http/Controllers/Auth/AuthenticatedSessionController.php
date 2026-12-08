<?php

namespace App\Http\Controllers\Auth;

use App\Http\Controllers\Controller;
use App\Http\Requests\Auth\LoginRequest;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Route;
use Inertia\Inertia;
use Inertia\Response;

class AuthenticatedSessionController extends Controller
{
    /**
     * The Android app's own entry screen -- "Staff Login" / "Parent Login", nothing else. The app's
     * capacitor.config.json points here, not at the public marketing homepage ("/"): a sales site with
     * a hero image and testimonials has no place inside a phone app someone is already using to sign in.
     * Logout (see destroy() below) also returns here, for the exact same reason -- a signed-out app
     * should land on the door it can walk back through, never the storefront.
     */
    public function portal(): Response
    {
        return Inertia::render('Auth/Portal');
    }

    /**
     * Whether this request is coming from the Android app rather than an ordinary browser tab -- set by
     * capacitor.config.json's android.appendUserAgent, never present on the real website. Used only to
     * decide where logout sends someone back to; nothing else behaves differently for the app.
     */
    private function isFromApp(Request $request): bool
    {
        return str_contains((string) $request->userAgent(), 'ParadiseHillsApp');
    }

    /**
     * Display the login view.
     */
    public function create(Request $request): Response
    {
        // The public site's header offers two doors in ("Parent Login" / "Staff Login", see
        // MarketingLayout.jsx) that both land on this one form -- `?as=` only changes the heading shown
        // and which audience LoginRequest::authenticate() checks the signed-in account against. A plain
        // /login with no `as` (an old bookmark, a deep link) keeps working for anyone, unrestricted.
        $audience = in_array($request->query('as'), ['parent', 'staff'], true) ? $request->query('as') : null;

        return Inertia::render('Auth/Login', [
            'canResetPassword' => Route::has('password.request'),
            'status' => session('status'),
            'audience' => $audience,
        ]);
    }

    /**
     * Handle an incoming authentication request.
     */
    public function store(LoginRequest $request): RedirectResponse
    {
        $request->authenticate();

        $request->session()->regenerate();

        return redirect()->intended(route('dashboard', absolute: false));
    }

    /**
     * Destroy an authenticated session.
     */
    public function destroy(Request $request): RedirectResponse
    {
        // `idle` is sent by the browser's inactivity timer (see config/session.php idle_logout_minutes): the
        // person did not choose to leave, so they go straight back to the sign-in form with a plain reason.
        $idle = $request->boolean('idle');

        Auth::guard('web')->logout();

        $request->session()->invalidate();

        $request->session()->regenerateToken();

        if ($idle) {
            return redirect()->route('login')->with('status', __('auth.idle_signed_out', ['minutes' => config('session.idle_logout_minutes')]));
        }

        return redirect($this->isFromApp($request) ? route('portal') : '/');
    }
}
