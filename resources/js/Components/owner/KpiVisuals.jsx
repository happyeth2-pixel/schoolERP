// Small, dependency-free KPI decorations -- same "build it plain" choice as DonutChart/Meter. Each is
// presentation only (no new data, just a different view of a number the KPI card already shows).

/** A thin two-tone bar: forest for the share already collected, a faint track for what's left. */
export function ProgressBar({ pct }) {
    const clamped = Math.max(0, Math.min(100, pct ?? 0));

    return (
        <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-[var(--glass-ink-tint)]">
            <div className="h-full rounded-full bg-[var(--glass-chart-revenue)]" style={{ width: `${clamped}%` }} />
        </div>
    );
}

/** A 12-point inline trend line -- the dataviz skill's own stat-tile sparkline spec, in the chart's
 *  one validated-safe hue so it never clashes with the page's brass/forest ink. */
export function Sparkline({ values }) {
    if (!values || values.length < 2) return null;

    const w = 120;
    const h = 28;
    const min = Math.min(...values);
    const max = Math.max(...values);
    const span = max - min || 1;
    const points = values.map((v, i) => {
        const x = (i / (values.length - 1)) * w;
        const y = h - ((v - min) / span) * h;
        return `${x},${y}`;
    });

    return (
        <svg viewBox={`0 0 ${w} ${h}`} className="mt-3 h-7 w-full" preserveAspectRatio="none" aria-hidden="true">
            <polyline points={points.join(' ')} fill="none" className="stroke-[var(--glass-chart-revenue)]" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        </svg>
    );
}

/** A minimal circular progress ring -- the same percentage the card's big number already states, just
 *  a second, faster-to-scan view of it. */
export function RingGauge({ pct, size = 44 }) {
    const clamped = Math.max(0, Math.min(100, pct ?? 0));
    const stroke = 4;
    const r = (size - stroke) / 2;
    const circumference = 2 * Math.PI * r;
    const offset = circumference * (1 - clamped / 100);

    return (
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="shrink-0" aria-hidden="true">
            <circle cx={size / 2} cy={size / 2} r={r} fill="none" className="stroke-[var(--glass-ink-tint)]" strokeWidth={stroke} />
            <circle
                cx={size / 2}
                cy={size / 2}
                r={r}
                fill="none"
                className="stroke-[var(--glass-brass)]"
                strokeWidth={stroke}
                strokeDasharray={circumference}
                strokeDashoffset={offset}
                strokeLinecap="round"
                transform={`rotate(-90 ${size / 2} ${size / 2})`}
            />
        </svg>
    );
}
