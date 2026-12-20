import { useState } from 'react';

// Single-series percentage line over time (0-100%), plain inline SVG. 2px line over a faint wash, a dot on
// every day (>= 8px), the latest value written at the end, and a crosshair + tooltip on hover or tap.
// One series, so no legend -- the card's title names it. A hidden table carries the same figures.
//
// points: [{ key, label (tooltip / table), short (axis), value (0-100), note? }], oldest first

const W = 600;
const H = 200;
const PAD = { left: 36, right: 40, top: 16, bottom: 28 };

export default function PercentTrend({ points, ariaLabel, testId }) {
    const [active, setActive] = useState(null);
    const plotW = W - PAD.left - PAD.right;
    const plotH = H - PAD.top - PAD.bottom;
    const n = points.length;
    const x = (i) => PAD.left + (n === 1 ? plotW / 2 : (i / (n - 1)) * plotW);
    const y = (v) => PAD.top + plotH - (Math.max(0, Math.min(100, v)) / 100) * plotH;
    const line = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${x(i)},${y(p.value)}`).join(' ');
    const area = n ? `M ${x(0)},${PAD.top + plotH} ${points.map((p, i) => `L ${x(i)},${y(p.value)}`).join(' ')} L ${x(n - 1)},${PAD.top + plotH} Z` : '';
    const last = n ? points[n - 1] : null;
    const current = active !== null ? points[active] : null;
    // label every axis tick when there are few, otherwise every other one so they never collide
    const every = n > 8 ? 2 : 1;

    return (
        <div className="relative" data-testid={testId}>
            <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={ariaLabel} onMouseLeave={() => setActive(null)}>
                {[0, 50, 100].map((v) => (
                    <g key={v}>
                        <line x1={PAD.left} x2={W - PAD.right} y1={y(v)} y2={y(v)} className="stroke-stone-200 dark:stroke-stone-700" strokeWidth={1} />
                        <text x={PAD.left - 6} y={y(v)} textAnchor="end" dominantBaseline="middle" className="fill-stone-500 tabular-nums dark:fill-stone-400" style={{ fontSize: 11 }}>{v}%</text>
                    </g>
                ))}
                <path d={area} className="fill-[var(--glass-chart-revenue)]" opacity={0.1} />
                <path d={line} fill="none" className="stroke-[var(--glass-chart-revenue)]" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
                {points.map((p, i) => (
                    <circle key={p.key} cx={x(i)} cy={y(p.value)} r={active === i ? 5 : 4} className="fill-[var(--glass-chart-revenue)] stroke-white dark:stroke-stone-900" strokeWidth={2} />
                ))}
                {last && (
                    <text x={x(n - 1) + 8} y={y(last.value)} dominantBaseline="middle" className="fill-stone-800 font-semibold tabular-nums dark:fill-stone-100" style={{ fontSize: 12 }}>{Math.round(last.value)}%</text>
                )}
                {points.map((p, i) => (i % every === (n - 1) % every ? (
                    <text key={`t-${p.key}`} x={x(i)} y={H - 9} textAnchor="middle" className="fill-stone-600 dark:fill-stone-400" style={{ fontSize: 11 }}>{p.short}</text>
                ) : null))}
                {current && <line x1={x(active)} x2={x(active)} y1={PAD.top} y2={PAD.top + plotH} className="stroke-stone-400" strokeWidth={1} />}
                {points.map((p, i) => (
                    <rect
                        key={`hit-${p.key}`}
                        x={x(i) - plotW / Math.max(n, 1) / 2}
                        y={PAD.top}
                        width={plotW / Math.max(n, 1)}
                        height={plotH}
                        fill="transparent"
                        onMouseEnter={() => setActive(i)}
                        onClick={() => setActive(active === i ? null : i)}
                    />
                ))}
            </svg>
            {current && (
                <div
                    className="pointer-events-none absolute top-0 z-10 -translate-x-1/2 rounded-lg border border-stone-200 bg-white px-3 py-2 text-sm shadow-lg dark:border-stone-600 dark:bg-stone-800"
                    style={{ left: `${(x(active) / W) * 100}%` }}
                    role="status"
                >
                    <p className="font-semibold text-stone-900 dark:text-stone-100">{current.label}</p>
                    <p className="tabular-nums text-stone-700 dark:text-stone-300">{current.value}%{current.note ? ` · ${current.note}` : ''}</p>
                </div>
            )}
            <table className="sr-only">
                <caption>{ariaLabel}</caption>
                <tbody>
                    {points.map((p) => <tr key={p.key}><th scope="row">{p.label}</th><td>{p.value}%</td></tr>)}
                </tbody>
            </table>
        </div>
    );
}
