import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

// A dependency-free inline-SVG area chart, the same "build it plain" choice as DonutChart/Meter
// elsewhere in this app -- no charting library pulled in just for this one card. Two series only
// (revenue, expenses), so per the dataviz skill this needs no sequential/diverging ramp -- just a
// validated categorical pair. Forest green and brass (this PAGE's own accent pair) both fail the
// palette validator as chart-mark fills -- too dark/low-chroma to read as marks rather than ink, and
// brass-vs-green fails the CVD floor outright on a dark surface -- so the series pair is green (this
// app's existing "good"/money-in colour) + blue for expenses, the one pairing that cleared every
// check in BOTH light and dark (see the validator runs in this change's history). Colours come from
// CSS custom properties (app.css's --glass-chart-*), not JS constants, so dark mode is a real second
// value, not a repaint of the light one -- this card used to force a fixed light surface for exactly
// the reason the validator explains above; that is no longer needed now that the pair itself holds up
// in both modes.
function compactMoney(n) {
    const abs = Math.abs(n);
    if (abs >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
    if (abs >= 1_000) return `${(n / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
    return `${Math.round(n)}`;
}

export default function RevenueExpenseChart({ series, currency = 'ETB' }) {
    const { t } = useTranslation();
    const [hoverIndex, setHoverIndex] = useState(null);

    const width = 640;
    const height = 260;
    const padLeft = 44;
    const padRight = 16;
    const padTop = 16;
    const padBottom = 28;
    const plotW = width - padLeft - padRight;
    const plotH = height - padTop - padBottom;

    const { points, maxValue, ticks } = useMemo(() => {
        const max = Math.max(1, ...series.flatMap((p) => [p.revenue, p.expenses]));
        // round the axis ceiling up to a clean step (dataviz skill: round y-ticks to clean numbers)
        const magnitude = 10 ** Math.floor(Math.log10(max || 1));
        const step = Math.ceil((max / magnitude) / 2) * (magnitude / 2) || magnitude;
        const ceiling = Math.ceil(max / step) * step;
        const n = series.length;
        const x = (i) => padLeft + (n === 1 ? plotW / 2 : (i / (n - 1)) * plotW);
        const y = (v) => padTop + plotH - (ceiling > 0 ? (v / ceiling) * plotH : 0);

        return {
            points: series.map((p, i) => ({ ...p, x: x(i), yRevenue: y(p.revenue), yExpenses: y(p.expenses) })),
            maxValue: ceiling,
            ticks: [0, 0.25, 0.5, 0.75, 1].map((f) => ({ value: ceiling * f, y: padTop + plotH - f * plotH })),
        };
    }, [series, plotW, plotH, padLeft, padTop]);

    const linePath = (key) => points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x},${p[key]}`).join(' ');
    const areaPath = (key) => {
        if (points.length === 0) return '';
        const baseline = padTop + plotH;
        return `M ${points[0].x},${baseline} ` + points.map((p) => `L ${p.x},${p[key]}`).join(' ') + ` L ${points[points.length - 1].x},${baseline} Z`;
    };

    const active = hoverIndex !== null ? points[hoverIndex] : null;

    return (
        <div>
            {/* Legend -- always present for 2+ series, the dependable identity channel (dataviz skill). */}
            <div className="mb-3 flex items-center gap-5 font-['Inter',sans-serif] text-[13px] text-[var(--glass-ink-muted)]">
                <span className="flex items-center gap-2">
                    <span className="h-2.5 w-2.5 rounded-full bg-[var(--glass-chart-revenue)]" aria-hidden="true" />
                    {t('exec.chart_legend_revenue', 'Tuition revenue')}
                </span>
                <span className="flex items-center gap-2">
                    <span className="h-2.5 w-2.5 rounded-full bg-[var(--glass-chart-expense)]" aria-hidden="true" />
                    {t('exec.chart_legend_expenses', 'Operating expenses')}
                </span>
            </div>

            {/* A relative wrapper scoped to just the plot, so the hover tooltip's `top-2` sits inside the
                chart (below the legend above it), never overlapping the legend row. */}
            <div className="relative">
            <svg
                viewBox={`0 0 ${width} ${height}`}
                className="w-full"
                role="img"
                aria-label={`Tuition revenue vs operating expenses, last ${series.length} months`}
                onMouseLeave={() => setHoverIndex(null)}
            >
                {/* Hairline gridlines -- one step off the surface, recessive, solid never dashed */}
                {ticks.map((t) => (
                    <line key={t.value} x1={padLeft} x2={width - padRight} y1={t.y} y2={t.y} className="stroke-[var(--glass-divider)]" strokeWidth={1} />
                ))}
                {ticks.map((t) => (
                    <text key={`label-${t.value}`} x={padLeft - 8} y={t.y} textAnchor="end" dominantBaseline="middle" className="fill-[var(--glass-ink-faint)] font-['Inter',sans-serif] tabular-nums" style={{ fontSize: 10 }}>
                        {compactMoney(t.value)}
                    </text>
                ))}

                {/* Area fills -- series hue at ~10% opacity, a wash never a saturated block */}
                <path d={areaPath('yRevenue')} className="fill-[var(--glass-chart-revenue)]" opacity={0.1} />
                <path d={areaPath('yExpenses')} className="fill-[var(--glass-chart-expense)]" opacity={0.12} />

                {/* Lines -- 2px, round join/cap */}
                <path d={linePath('yRevenue')} fill="none" className="stroke-[var(--glass-chart-revenue)]" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
                <path d={linePath('yExpenses')} fill="none" className="stroke-[var(--glass-chart-expense)]" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />

                {/* Direct end labels -- the endpoint only, never every point */}
                {points.length > 0 && (
                    <>
                        <circle cx={points[points.length - 1].x} cy={points[points.length - 1].yRevenue} r={4} className="fill-[var(--glass-chart-revenue)] stroke-[var(--glass-surface-strong)]" strokeWidth={2} />
                        <circle cx={points[points.length - 1].x} cy={points[points.length - 1].yExpenses} r={4} className="fill-[var(--glass-chart-expense)] stroke-[var(--glass-surface-strong)]" strokeWidth={2} />
                    </>
                )}

                {/* Month axis */}
                {points.map((p, i) => (
                    <text key={p.month} x={p.x} y={height - 8} textAnchor="middle" className="fill-[var(--glass-ink-faint)] font-['Inter',sans-serif] tabular-nums" style={{ fontSize: 10 }}>
                        {p.month.split(' ')[0]}
                    </text>
                ))}

                {/* Hover layer: a crosshair + wider invisible hit targets, one per month */}
                {active && (
                    <line x1={active.x} x2={active.x} y1={padTop} y2={padTop + plotH} className="stroke-[var(--glass-ink)]" strokeOpacity={0.25} strokeWidth={1} />
                )}
                {points.map((p, i) => (
                    <rect
                        key={`hit-${p.month}`}
                        x={p.x - plotW / Math.max(points.length, 1) / 2}
                        y={padTop}
                        width={plotW / Math.max(points.length, 1)}
                        height={plotH}
                        fill="transparent"
                        onMouseEnter={() => setHoverIndex(i)}
                    />
                ))}
            </svg>

            {/* Tooltip -- composited over the chart, not a native title attribute */}
            {active && (
                <div
                    className="pointer-events-none absolute top-2 z-10 -translate-x-1/2 rounded-lg border border-[var(--glass-border)] bg-[var(--glass-surface-strong)] px-3 py-2 text-[12px] shadow-[0_8px_20px_-8px_rgba(20,54,40,0.25)] backdrop-blur-md"
                    style={{ left: `${(active.x / width) * 100}%` }}
                >
                    <p className="font-['Inter',sans-serif] font-semibold text-[var(--glass-ink)]">{active.month}</p>
                    <p className="font-['Inter',sans-serif] tabular-nums text-[var(--glass-chart-revenue)]">{t('exec.chart_tooltip_revenue', 'Revenue')} {compactMoney(active.revenue)} {currency}</p>
                    <p className="font-['Inter',sans-serif] tabular-nums text-[var(--glass-chart-expense)]">{t('exec.chart_tooltip_expenses', 'Expenses')} {compactMoney(active.expenses)} {currency}</p>
                </div>
            )}
            </div>
        </div>
    );
}
