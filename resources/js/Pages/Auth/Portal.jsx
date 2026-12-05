import { AcademicCapIcon, HomeModernIcon } from '@heroicons/react/24/outline';
import { Head, Link } from '@inertiajs/react';
import { useTranslation } from 'react-i18next';

/**
 * The Android app's own front door -- never the public marketing homepage (see
 * AuthenticatedSessionController::portal() and capacitor.config.json's server.url). Just the crest and
 * two ways in; picking one lands on the exact same staff/parent login door the website's own header
 * already offers (Login.jsx's LuxuryDoor, via ?as=staff / ?as=parent), so there is only one login
 * screen to maintain, not a second copy for the app.
 */
export default function Portal() {
    const { t } = useTranslation();

    return (
        <div className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-gradient-to-br from-[#F4F1EA] to-[#DCE5DF] px-4 py-10">
            <Head title={t('signin.title')} />

            <div className="relative mx-auto flex w-full max-w-md flex-col items-center">
                <div className="w-full rounded-3xl border border-[rgba(255,255,255,0.9)] bg-white/70 p-8 text-center shadow-[0_20px_50px_rgba(20,54,40,0.08)] backdrop-blur-xl">
                    <span className="mx-auto flex h-20 w-20 items-center justify-center rounded-full border-2 border-[#B08D57] bg-white p-1 shadow-sm">
                        <img src="/images/brand/paradise-logo.jpg" alt="School of Paradise Hills crest" className="h-full w-full rounded-full object-cover" />
                    </span>

                    <h1 className="mt-5 font-['Playfair_Display',serif] text-2xl font-bold text-[#143628]">{t('signin.title')}</h1>

                    <div className="mt-8 space-y-4">
                        <Link
                            href={`${route('login')}?as=staff`}
                            className="flex min-h-[64px] w-full items-center justify-center gap-3 rounded-2xl bg-[#143628] px-6 font-['Inter',sans-serif] text-base font-semibold text-white transition-colors hover:bg-[#1c4a37]"
                        >
                            <AcademicCapIcon className="h-6 w-6 shrink-0" aria-hidden="true" />
                            {t('signin.staff_door')}
                        </Link>
                        <Link
                            href={`${route('login')}?as=parent`}
                            className="flex min-h-[64px] w-full items-center justify-center gap-3 rounded-2xl border-2 border-[#143628] px-6 font-['Inter',sans-serif] text-base font-semibold text-[#143628] transition-colors hover:bg-[#143628]/5"
                        >
                            <HomeModernIcon className="h-6 w-6 shrink-0" aria-hidden="true" />
                            {t('signin.parent_door')}
                        </Link>
                    </div>
                </div>
            </div>
        </div>
    );
}
