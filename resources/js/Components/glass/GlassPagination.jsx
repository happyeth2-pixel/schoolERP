import { ChevronLeftIcon, ChevronRightIcon } from '@heroicons/react/24/outline';
import { useTranslation } from 'react-i18next';

// The warm-glass counterpart to Components/Pagination.jsx -- identical props (meta, onPageChange) and
// the same page-number-collapsing logic, just glass pill buttons instead of the plain bordered ones.
function pageNumbers(current, last) {
    if (last <= 1) return [];
    const span = 1;
    const pages = new Set([1, last, current]);
    for (let d = 1; d <= span; d++) {
        if (current - d >= 1) pages.add(current - d);
        if (current + d <= last) pages.add(current + d);
    }
    const sorted = [...pages].sort((a, b) => a - b);
    const out = [];
    let prev = null;
    for (const p of sorted) {
        if (prev !== null && p - prev > 1) out.push('…');
        out.push(p);
        prev = p;
    }
    return out;
}

export default function GlassPagination({ meta, onPageChange }) {
    const { t } = useTranslation();
    if (!meta || meta.total === 0) return null;

    const { current_page: current, last_page: last, from, to, total } = meta;

    return (
        <nav className="flex flex-col gap-3 font-['Inter',sans-serif] sm:flex-row sm:items-center sm:justify-between" aria-label={t('common.page_of', { page: current, total: last })}>
            <p className="text-sm text-[var(--glass-ink-muted)]">
                {total === 1 ? t('common.showing_range_one') : t('common.showing_range', { from, to, total: total.toLocaleString() })}
            </p>

            {last > 1 && (
                <div className="flex items-center justify-center gap-1.5 rounded-full border border-[var(--glass-border)] bg-[var(--glass-surface)] p-1 backdrop-blur-md">
                    <button
                        type="button"
                        onClick={() => onPageChange(current - 1)}
                        disabled={current <= 1}
                        aria-label={t('common.previous')}
                        className="flex h-9 min-w-[36px] items-center justify-center gap-1 rounded-full px-3 text-sm font-medium text-[var(--glass-ink-body)] hover:bg-[var(--glass-hover)] disabled:cursor-not-allowed disabled:opacity-40"
                    >
                        <ChevronLeftIcon className="h-4 w-4" aria-hidden="true" />
                        <span className="hidden sm:inline">{t('common.previous')}</span>
                    </button>

                    <span className="flex items-center gap-1">
                        {pageNumbers(current, last).map((p, i) => p === '…' ? (
                            <span key={`ellipsis-${i}`} className="px-1 text-[var(--glass-ink-faint)]" aria-hidden="true">…</span>
                        ) : (
                            <button
                                key={p}
                                type="button"
                                onClick={() => onPageChange(p)}
                                aria-current={p === current ? 'page' : undefined}
                                className={`hidden h-9 min-w-[36px] items-center justify-center rounded-full px-3 text-sm font-medium tabular-nums sm:flex ${p === current ? 'bg-[var(--glass-active-bg)] text-white' : 'text-[var(--glass-ink-body)] hover:bg-[var(--glass-hover)]'}`}
                            >
                                {p}
                            </button>
                        ))}
                        <span className="text-sm text-[var(--glass-ink-body)] sm:hidden">{t('common.page_of', { page: current, total: last })}</span>
                    </span>

                    <button
                        type="button"
                        onClick={() => onPageChange(current + 1)}
                        disabled={current >= last}
                        aria-label={t('common.next')}
                        className="flex h-9 min-w-[36px] items-center justify-center gap-1 rounded-full px-3 text-sm font-medium text-[var(--glass-ink-body)] hover:bg-[var(--glass-hover)] disabled:cursor-not-allowed disabled:opacity-40"
                    >
                        <span className="hidden sm:inline">{t('common.next')}</span>
                        <ChevronRightIcon className="h-4 w-4" aria-hidden="true" />
                    </button>
                </div>
            )}
        </nav>
    );
}
