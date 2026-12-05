import Checkbox from '@/Components/Checkbox';
import PasswordField from '@/Components/PasswordField';
import { Button, Field, Input } from '@/Components/ui';
import i18n from '@/i18n';
import GuestLayout from '@/Layouts/GuestLayout';
import { AcademicCapIcon, EyeIcon, EyeSlashIcon, HomeModernIcon, ShieldCheckIcon } from '@heroicons/react/24/outline';
import { Head, useForm } from '@inertiajs/react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

const LANGUAGES = [
    ['en', 'English'],
    ['am', 'አማርኛ'],
    ['om', 'Afaan Oromoo'],
    ['ti', 'ትግርኛ'],
];

function PreLoginLanguagePicker() {
    const [current, setCurrent] = useState(i18n.language);

    const choose = (code) => {
        i18n.changeLanguage(code);
        setCurrent(code);
    };

    return (
        <div className="mb-4 flex flex-wrap justify-center gap-2">
            {LANGUAGES.map(([code, label]) => (
                <button
                    key={code}
                    type="button"
                    onClick={() => choose(code)}
                    aria-pressed={current === code}
                    className={`min-h-[44px] rounded-full px-4 text-sm font-medium ${
                        current === code
                            ? 'bg-brand-600 text-white'
                            : 'bg-stone-100 text-stone-700 hover:bg-stone-200 dark:bg-stone-700 dark:text-stone-300 dark:hover:bg-stone-600'
                    }`}
                >
                    {label}
                </button>
            ))}
        </div>
    );
}

// The floating pill version of the language picker, for the two bespoke "door" pages below -- same
// four languages, same i18n.changeLanguage() call, just styled as a top-right frosted pill bar
// instead of a centered row, per that page's own look.
function FloatingLanguagePill() {
    const [current, setCurrent] = useState(i18n.language);

    const choose = (code) => {
        i18n.changeLanguage(code);
        setCurrent(code);
    };

    return (
        <div className="fixed right-4 top-4 z-20 flex flex-wrap items-center gap-1 rounded-full border border-[rgba(255,255,255,0.8)] bg-white/60 p-1 shadow-[0_8px_24px_-12px_rgba(20,54,40,0.25)] backdrop-blur-md sm:right-6 sm:top-6">
            {LANGUAGES.map(([code, label]) => (
                <button
                    key={code}
                    type="button"
                    onClick={() => choose(code)}
                    aria-pressed={current === code}
                    className={`min-h-[36px] rounded-full px-3 font-['Inter',sans-serif] text-xs font-semibold transition-colors ${
                        current === code ? 'bg-[#143628] text-white' : 'text-[#2A3330] hover:bg-[#143628]/8'
                    }`}
                >
                    {label}
                </button>
            ))}
        </div>
    );
}

/** A generic ornamental line-art motif (concentric rings + a simple compass-rose/laurel tick pattern) --
 *  not literally the real crest's artwork (there is no vector line-art version of it to trace), just a
 *  low-opacity architectural watermark in the brief's own two accent colours, sized to bleed softly
 *  behind the glass card the way a real engraved crest backdrop would. */
function CrestWatermark() {
    return (
        <svg className="pointer-events-none absolute inset-0 h-full w-full" viewBox="0 0 1000 1000" aria-hidden="true" preserveAspectRatio="xMidYMid slice">
            <g transform="translate(500, 420)" fill="none">
                <circle r="460" stroke="#143628" strokeWidth="1.5" opacity="0.08" />
                <circle r="410" stroke="#B08D57" strokeWidth="1.5" opacity="0.08" />
                <circle r="360" stroke="#143628" strokeWidth="1" opacity="0.06" />
                {Array.from({ length: 24 }).map((_, i) => {
                    const angle = (i / 24) * Math.PI * 2;
                    const x1 = Math.cos(angle) * 410;
                    const y1 = Math.sin(angle) * 410;
                    const x2 = Math.cos(angle) * 460;
                    const y2 = Math.sin(angle) * 460;
                    return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke="#B08D57" strokeWidth="1.5" opacity="0.08" />;
                })}
                <path d="M0,-260 L40,-180 L0,-140 L-40,-180 Z" stroke="#143628" strokeWidth="1.5" opacity="0.07" />
                <path d="M0,260 L40,180 L0,140 L-40,180 Z" stroke="#143628" strokeWidth="1.5" opacity="0.07" />
            </g>
        </svg>
    );
}

/** A small, generic flag glyph beside the phone field's +251 prefix -- three plain stripes and a disc,
 *  not an official rendering, just a quick visual cue that this is an Ethiopian mobile number. */
function FlagGlyph() {
    return (
        <svg width="20" height="14" viewBox="0 0 20 14" className="shrink-0 rounded-[2px]" aria-hidden="true">
            <rect width="20" height="14" fill="#DA121A" />
            <rect width="20" height="9.33" fill="#FCDD09" />
            <rect width="20" height="4.67" fill="#078930" />
            <circle cx="10" cy="7" r="3" fill="#0F47AF" />
        </svg>
    );
}

function LuxuryDoor({ audience, status, data, setData, errors, clearErrors, processing, submit }) {
    const { t } = useTranslation();
    const [shown, setShown] = useState(false);
    const [forgotOpen, setForgotOpen] = useState(false);
    const Icon = audience === 'parent' ? HomeModernIcon : AcademicCapIcon;

    return (
        <div className="relative min-h-screen overflow-hidden bg-gradient-to-br from-[#F4F1EA] to-[#DCE5DF] px-4 py-10">
            <CrestWatermark />
            <FloatingLanguagePill />

            <div className="relative mx-auto flex min-h-screen max-w-md flex-col items-center justify-center">
                <div className="w-full rounded-3xl border border-[rgba(255,255,255,0.9)] bg-white/70 p-8 shadow-[0_20px_50px_rgba(20,54,40,0.08)] backdrop-blur-xl">
                    <div className="flex flex-col items-center text-center">
                        <span className="flex h-20 w-20 items-center justify-center rounded-full border-2 border-[#B08D57] bg-white p-1 shadow-sm">
                            <img src="/images/brand/paradise-logo.jpg" alt="School of Paradise Hills crest" className="h-full w-full rounded-full object-cover" />
                        </span>
                        <h1 className="mt-5 font-['Playfair_Display',serif] text-2xl font-bold text-[#143628]">{t('signin.title')}</h1>
                        <p className="mt-1.5 flex items-center gap-1.5 font-['Inter',sans-serif] text-xs font-semibold uppercase tracking-[0.12em] text-[#8A6A3E]" data-testid="login-audience-badge">
                            <Icon className="h-4 w-4" aria-hidden="true" />
                            {audience === 'parent' ? t('signin.parent_door', 'Parent Login') : t('signin.staff_door', 'Staff Login')}
                        </p>
                    </div>

                    {status && <div className="mt-5 rounded-xl bg-emerald-50 px-4 py-3 text-center text-sm font-medium text-emerald-800">{status}</div>}

                    <form onSubmit={submit} className="mt-7 space-y-5" data-testid="login-form">
                        <div>
                            <div className="mb-1.5 flex items-end justify-between gap-2">
                                <label htmlFor="phone" className="font-['Inter',sans-serif] text-sm font-semibold text-[#143628]">{t('signin.phone')}</label>
                                <span className="font-['Inter',sans-serif] text-xs tabular-nums text-[#8C9690]">0911 22 33 44</span>
                            </div>
                            <div className="relative">
                                <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2">
                                    <FlagGlyph />
                                </span>
                                <input
                                    id="phone"
                                    type="tel"
                                    inputMode="tel"
                                    name="phone"
                                    value={data.phone}
                                    autoComplete="username"
                                    autoFocus
                                    onChange={(e) => { clearErrors('phone'); setData('phone', e.target.value); }}
                                    className="w-full rounded-xl border border-[rgba(255,255,255,0.9)] bg-white/80 py-3 pl-12 pr-4 font-['Inter',sans-serif] text-base tabular-nums text-[#143628] placeholder:text-[#8C9690] focus:border-[#B08D57] focus:outline-none focus:ring-1 focus:ring-[#B08D57]"
                                    aria-invalid={errors.phone ? true : undefined}
                                />
                            </div>
                            {errors.phone && <p className="mt-1.5 font-['Inter',sans-serif] text-sm font-medium text-red-700">{errors.phone}</p>}
                        </div>

                        <div>
                            <label htmlFor="password" className="mb-1.5 block font-['Inter',sans-serif] text-sm font-semibold text-[#143628]">{t('auth.password')}</label>
                            <div className="relative">
                                <input
                                    id="password"
                                    type={shown ? 'text' : 'password'}
                                    value={data.password}
                                    autoComplete="current-password"
                                    autoCapitalize="none"
                                    autoCorrect="off"
                                    spellCheck={false}
                                    onChange={(e) => { clearErrors('password'); setData('password', e.target.value); }}
                                    className="w-full rounded-xl border border-[rgba(255,255,255,0.9)] bg-white/80 py-3 pl-4 pr-12 font-['Inter',sans-serif] text-base text-[#143628] focus:border-[#B08D57] focus:outline-none focus:ring-1 focus:ring-[#B08D57]"
                                    aria-invalid={errors.password ? true : undefined}
                                />
                                <button
                                    type="button"
                                    onClick={() => setShown((s) => !s)}
                                    aria-pressed={shown}
                                    aria-label={shown ? t('signin.hide_password') : t('signin.show_password')}
                                    title={shown ? t('signin.hide_password') : t('signin.show_password')}
                                    className="absolute right-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-[#8A6A3E] hover:bg-[#143628]/8"
                                >
                                    {shown ? <EyeSlashIcon className="h-5 w-5" /> : <EyeIcon className="h-5 w-5" />}
                                </button>
                            </div>
                            {errors.password && <p className="mt-1.5 font-['Inter',sans-serif] text-sm font-medium text-red-700">{errors.password}</p>}
                        </div>

                        <div className="flex items-center justify-between gap-3">
                            <label className="flex items-center gap-2.5">
                                <input
                                    type="checkbox"
                                    checked={data.remember}
                                    onChange={(e) => setData('remember', e.target.checked)}
                                    className="h-5 w-5 rounded border-[#B08D57]/50 text-[#143628] focus:ring-[#143628]"
                                />
                                <span className="font-['Inter',sans-serif] text-sm text-[#2A3330]">{t('auth.remember_me')}</span>
                            </label>

                            <div className="relative">
                                <button
                                    type="button"
                                    onClick={() => setForgotOpen((o) => !o)}
                                    aria-expanded={forgotOpen}
                                    className="font-['Inter',sans-serif] text-sm font-medium text-[#8A6A3E] hover:underline"
                                >
                                    {t('signin.forgot_trigger', 'Forgot password?')}
                                </button>
                                {forgotOpen && (
                                    <div
                                        role="status"
                                        className="absolute right-0 top-full z-10 mt-2 w-60 rounded-xl border border-[rgba(255,255,255,0.9)] bg-white/95 p-3 text-left font-['Inter',sans-serif] text-xs text-[#2A3330] shadow-[0_12px_32px_-12px_rgba(20,54,40,0.3)] backdrop-blur-md"
                                    >
                                        {t('signin.forgot_popover', 'Ask the school office. They will give you a new one.')}
                                    </div>
                                )}
                            </div>
                        </div>

                        <button
                            type="submit"
                            disabled={processing}
                            className="flex w-full items-center justify-center gap-2 rounded-xl border border-[#B08D57]/60 bg-[#143628] py-3.5 font-['Inter',sans-serif] text-base font-semibold text-white shadow-[0_10px_24px_-10px_rgba(20,54,40,0.5)] transition-transform hover:-translate-y-0.5 hover:bg-[#0E2A20] disabled:opacity-60 disabled:hover:translate-y-0"
                        >
                            {t('signin.submit_button', 'Sign In to Portal')} →
                        </button>
                    </form>

                    <div className="mt-6 border-t border-[rgba(20,54,40,0.08)] pt-4">
                        <p className="flex items-center justify-center gap-1.5 text-center font-['Inter',sans-serif] text-xs text-[#8C9690]">
                            <ShieldCheckIcon className="h-4 w-4 shrink-0 text-[#B08D57]" aria-hidden="true" />
                            {t('signin.password_reminder')}
                        </p>
                    </div>
                </div>
            </div>
        </div>
    );
}

// Sign in with a phone number (any everyday form: 0911..., 0711..., +251911...). The server turns it into one
// canonical number and gives the same answer for a wrong number and a wrong password, so nothing reveals which
// accounts exist. Forgetting the password is solved at the school office, not by email.
//
// Three looks share one form/submit underneath: the plain generic door (no ?as=, GuestLayout's own calm
// paper-and-cross look, unchanged) and the two bespoke "warm glass" doors below (?as=staff / ?as=parent) --
// a deliberately more ceremonial, fixed-light presentation (like the public marketing pages, it does not
// follow the app's dark-mode toggle) for the two entry points people actually bookmark and return to.
export default function Login({ status, audience }) {
    const { t } = useTranslation();
    // Capacitor injects this bridge into every page it loads, including a remote one like this site --
    // `isNativePlatform()` is only ever true inside the Android app, never in a normal browser tab, so
    // this changes nothing about the website. Defaults to staying signed in there specifically, since a
    // phone app that asks for the password every time it's reopened is the one thing this was built to
    // avoid; the checkbox still lets anyone on a shared device opt back out.
    const isApp = typeof window !== 'undefined' && window.Capacitor?.isNativePlatform?.();
    const { data, setData, post, processing, errors, reset, clearErrors } = useForm({
        phone: '',
        password: '',
        remember: isApp,
        audience: audience ?? '',
    });

    const submit = (e) => {
        e.preventDefault();

        post(route('login'), {
            onFinish: () => reset('password'),
        });
    };

    if (audience === 'staff' || audience === 'parent') {
        return (
            <>
                <Head title={t('auth.log_in')} />
                <LuxuryDoor audience={audience} status={status} data={data} setData={setData} errors={errors} clearErrors={clearErrors} processing={processing} submit={submit} />
            </>
        );
    }

    return (
        <GuestLayout>
            <Head title={t('auth.log_in')} />

            <PreLoginLanguagePicker />

            <h1 className="mb-5 text-center text-2xl font-bold text-stone-900 dark:text-stone-100">{t('signin.title')}</h1>

            {status && <div className="mb-4 text-base font-medium text-green-700">{status}</div>}

            <p className="mb-4 rounded-lg border border-gold-300 bg-gold-100 px-4 py-3 text-center text-sm font-medium text-stone-800 dark:border-gold-600 dark:bg-stone-800 dark:text-gold-300" data-testid="password-reminder">
                {t('signin.password_reminder')}
            </p>

            <form onSubmit={submit} className="space-y-5" data-testid="login-form">
                <Field id="phone" label={t('signin.phone')} hint={t('signin.phone_hint')} error={errors.phone}>
                    <Input
                        type="tel"
                        inputMode="tel"
                        name="phone"
                        value={data.phone}
                        autoComplete="username"
                        autoFocus
                        onChange={(e) => { clearErrors('phone'); setData('phone', e.target.value); }}
                    />
                </Field>

                <PasswordField id="password" label={t('auth.password')} value={data.password} error={errors.password} onChange={(v) => setData('password', v)} />

                <label className="flex min-h-[48px] items-center gap-3">
                    <Checkbox name="remember" checked={data.remember} onChange={(e) => setData('remember', e.target.checked)} />
                    <span className="text-base text-stone-700 dark:text-stone-300">{t('auth.remember_me')}</span>
                </label>

                <Button type="submit" fullWidth busy={processing}>{t('auth.log_in')}</Button>

                <p className="text-center text-base text-stone-700 dark:text-stone-300" data-testid="forgot-note">{t('signin.forgot_office')}</p>
            </form>
        </GuestLayout>
    );
}
