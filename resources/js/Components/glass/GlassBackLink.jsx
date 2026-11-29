import { ArrowLeftIcon } from '@heroicons/react/24/outline';
import { Link } from '@inertiajs/react';

// The warm-glass counterpart to Components/ui/Layout.jsx's <BackLink> -- identical props
// (href, children, big), so a page can switch without touching its own markup.
export function GlassBackLink({ href, children, big = false }) {
    if (big) {
        return (
            <Link
                href={href}
                className="mb-4 flex min-h-[56px] w-full items-center justify-center gap-2 rounded-xl border border-[var(--glass-border)] bg-[var(--glass-surface)] px-4 font-['Inter',sans-serif] text-lg font-bold text-[var(--glass-ink)] backdrop-blur-md hover:border-[var(--glass-brass)]"
            >
                <ArrowLeftIcon className="h-6 w-6" aria-hidden="true" />
                {children}
            </Link>
        );
    }

    return (
        <Link href={href} className="-ml-2 inline-flex min-h-[48px] items-center gap-2 rounded-lg px-2 font-['Inter',sans-serif] text-base font-medium text-[var(--glass-brass-text)] hover:underline">
            <ArrowLeftIcon className="h-5 w-5" aria-hidden="true" />
            {children}
        </Link>
    );
}
