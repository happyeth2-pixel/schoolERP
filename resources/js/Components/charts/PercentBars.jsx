import { useState } from 'react';

// Single-series percentage bars (0-100%), plain inline SVG like the app's other charts -- no chart library,
// so pages stay light. One series, so no legend: the card's title names it. Thin bars with a rounded top
// anchored to the baseline, hairline gridlines, a tap/hover tooltip with big hit targets, values written
// above the bars only when there are few of them, and a hidden table for screen readers.
//
// items: [{ key, label (tooltip / table), short (axis), value (0-100 or null), note? }]

const W = 600;
const H = 220;
const PAD = { left: 36, right: 8, top: 22, bottom: 28 };

export default function PercentBars({ items, ariaLabel, testId }) {
    const [active, setActive] = useState(null);
    const plotW = W - PAD.left - PAD.right;
    const plotH = H - PAD.top - PAD.bottom;
    const slot = plotW / Math.max(items.length, 1);
    const barW = Math.min(44, slot * 0.6);
    const y = (v) => PAD.top + plotH - (Math.max(0, Math.min(100, v)) / 100) * plotH;
    const showValues = items.length <= 8;
    const current = active !== null ? items[active] : null;

    const barPath = (x, top) => {
        const bottom = PAD.top + plotH;
        const r = Math.min(4, barW / 2, Math.max(0, bottom - top));
        return `M ${x},${bottom} L ${x},${top + r} Q ${x},${top} ${x + r},${top} L ${x + barW - r},${top} Q ${x + barW},${top} ${x + barW},${top + r} L ${x + barW},${bottom} Z`;
    };

    return (
        <div className="relative" data-testid={testId}>
            <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={ariaLabel} onMouseLeave={() => setActive(null)}>
                {[0, 50, 100].map((v) => (
                    <g key={v}>
                        <line x1={PAD.left} x2={W - PAD.right} y1={y(v)} y2={y(v)} className="stroke-stone-200 dark:stroke-stone-700" strokeWidth={1} />
                        <text x={PAD.left - 6} y={y(v)} textAnchor="end" dominantBaseline="middle" className="fill-stone-500 tabular-nums dark:fill-stone-400" style={{ fontSize: 11 }}>{v}%</text>
                    </g>
                ))}
                {items.map((it, i) => {
                    const x = PAD.left + slot * i + (slot - barW) / 2;
                    const has = it.value !== null && it.value !== undefined;
                    return (
                        <g key={it.key}>
                            {has && <path d={barPath(x, y(it.value))} className="fill-[var(--glass-chart-revenue)]" opacity={active === null || active === i ? 1 : 0.45} />}
                            {has && showValues && (
                                <text x={x + barW / 2} y={y(it.value) - 6} textAnchor="middle" className="fill-stone-700 font-semibold tabular-nums dark:fill-stone-200" style={{ fontSize: 12 }}>{Math.round(it.value)}%</text>
                            )}
                            <text x={x + barW / 2} y={H - 9} textAnchor="middle" className="fill-stone-600 dark:fill-stone-400" style={{ fontSize: 11 }}>{it.short}</text>
                            <rect
                                x={PAD.left + slot * i}
                                y={PAD.top}
                                width={slot}
                                height={plotH + PAD.bottom}
                                fill="transparent"
                                onMouseEnter={() => setActive(i)}
                                onClick={() => setActive(active === i ? null : i)}
                            />
                        </g>
                    );
                })}
            </svg>
            {current && (
                <div
                    className="pointer-events-none absolute top-0 z-10 -translate-x-1/2 rounded-lg border border-stone-200 bg-white px-3 py-2 text-sm shadow-lg dark:border-stone-600 dark:bg-stone-800"
                    style={{ left: `${((PAD.left + slot * active + slot / 2) / W) * 100}%` }}
                    role="status"
                >
                    <p className="font-semibold text-stone-900 dark:text-stone-100">{current.label}</p>
                    <p className="tabular-nums text-stone-700 dark:text-stone-300">{current.value === null ? '—' : `${current.value}%`}{current.note ? ` · ${current.note}` : ''}</p>
                </div>
            )}
            <table className="sr-only">
                <caption>{ariaLabel}</caption>
                <tbody>
                    {items.map((it) => <tr key={it.key}><th scope="row">{it.label}</th><td>{it.value === null ? '—' : `${it.value}%`}</td></tr>)}
                </tbody>
            </table>
        </div>
    );
}
