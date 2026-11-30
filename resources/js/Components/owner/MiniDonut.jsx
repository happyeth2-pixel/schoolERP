// A small, dependency-free donut for a module widget's status breakdown (library overdue/on-time,
// discipline open/resolved, security concerning/normal...). Colors alone are never the only encoding --
// the dataviz skill's own rule for a CVD pair at the floor -- so a labelled legend with the exact count
// always renders beside it; the ring is a glance, the legend is the fact.
export default function MiniDonut({ segments, size = 72 }) {
    const total = segments.reduce((sum, s) => sum + s.value, 0);
    const stroke = size * 0.22;
    const r = (size - stroke) / 2;
    const circumference = 2 * Math.PI * r;

    let offset = 0;
    const arcs = total > 0
        ? segments.filter((s) => s.value > 0).map((s) => {
            const fraction = s.value / total;
            const dash = fraction * circumference;
            const arc = { ...s, dash, offset };
            offset += dash;
            return arc;
        })
        : [];

    return (
        <div className="flex items-center gap-4">
            <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="shrink-0" aria-hidden="true">
                <circle cx={size / 2} cy={size / 2} r={r} fill="none" className="stroke-[var(--glass-ink-tint)]" strokeWidth={stroke} />
                {arcs.map((arc, i) => (
                    <circle
                        key={i}
                        cx={size / 2}
                        cy={size / 2}
                        r={r}
                        fill="none"
                        stroke={arc.color}
                        strokeWidth={stroke}
                        strokeDasharray={`${arc.dash} ${circumference - arc.dash}`}
                        strokeDashoffset={-arc.offset}
                        transform={`rotate(-90 ${size / 2} ${size / 2})`}
                    />
                ))}
            </svg>
            <ul className="flex flex-col gap-1">
                {segments.map((s, i) => (
                    <li key={i} className="flex items-center gap-2 font-['Inter',sans-serif] text-[13px] text-[var(--glass-ink-body)]">
                        <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: s.color }} aria-hidden="true" />
                        <span className="font-semibold tabular-nums text-[var(--glass-ink)]">{s.value}</span>
                        <span className="text-[var(--glass-ink-muted)]">{s.label}</span>
                    </li>
                ))}
            </ul>
        </div>
    );
}
