import { Head } from '@inertiajs/react';

// The warm-glass counterpart to Components/ui/Layout.jsx's <Page> -- same props, same structure
// (title/description/back/actions, width, a space-y-6 children column), so any page can switch to
// this one for every role except parent/teacher without touching its own markup. See GlassCard.jsx
// for the matching section container, and Pages/Dashboard.jsx's OwnerExecutiveDashboard for the
// original version of this backdrop. Width is intentionally simpler than Page's full PAGE_WIDTH map
// (these are the small "my own stuff" pages the sidebar's Overview section links to, never a wide
// data-table screen), but takes the same width prop so a page can switch without changing it.
const WIDTH = {
    default: 'max-w-3xl',
    narrow: 'max-w-xl',
    wide: 'max-w-5xl',
};

export function GlassPage({ title, description, back, actions, width = 'default', children }) {
    return (
        <>
            <Head title={title} />
            <div className="relative min-h-screen w-full overflow-x-hidden py-6 sm:py-8">
                <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
                    <span className="absolute -left-20 -top-24 h-96 w-96 rounded-full bg-[var(--glass-brass-tint)] blur-3xl" />
                    <span className="absolute right-0 top-1/3 h-[28rem] w-[28rem] rounded-full bg-[var(--glass-ink-tint)] blur-3xl" />
                </div>

                <div className={`relative mx-auto space-y-6 px-4 sm:px-6 lg:px-8 ${WIDTH[width] ?? WIDTH.default}`}>
                    <div>
                        {back && <div className="mb-1">{back}</div>}
                        <div className="flex flex-wrap items-start justify-between gap-4">
                            <div className="min-w-0">
                                <h1 className="font-['Playfair_Display',serif] text-2xl font-bold tracking-tight text-[var(--glass-ink)]">{title}</h1>
                                {description && <p className="mt-1 max-w-2xl font-['Inter',sans-serif] text-base text-[var(--glass-ink-muted)]">{description}</p>}
                            </div>
                            {actions && <div className="flex flex-wrap items-center gap-3">{actions}</div>}
                        </div>
                    </div>
                    <div className="space-y-6">{children}</div>
                </div>
            </div>
        </>
    );
}
