// A single executive KPI tile for the owner's dashboard: warm frosted glass (white/65 + blur, a crisp
// hairline border, never a glow or a heavy shadow), Playfair Display for the label, Inter tabular-nums
// for the value. Deliberately its own look -- see Pages/Dashboard.jsx's OwnerExecutiveDashboard --
// GlassStatTile (every other role's dashboard tile) is left exactly as it is.
export default function KpiCard({ label, value, caption, icon: Icon, tone = 'forest', children }) {
    const iconTone = tone === 'brass'
        ? 'bg-[var(--glass-brass-tint)] text-[var(--glass-brass-text)]'
        : 'bg-[var(--glass-ink-tint)] text-[var(--glass-ink)]';

    return (
        <div className="relative overflow-hidden rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-surface)] p-5 shadow-[0_1px_2px_rgba(20,54,40,0.06)] backdrop-blur-md">
            <div className="flex items-start justify-between gap-3">
                <p className="font-['Playfair_Display',serif] text-[13px] font-semibold uppercase tracking-[0.06em] text-[var(--glass-ink-muted)]">{label}</p>
                {Icon && (
                    <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${iconTone}`}>
                        <Icon className="h-5 w-5" />
                    </span>
                )}
            </div>
            <p className="mt-3 font-['Inter',sans-serif] text-[28px] font-bold tabular-nums leading-none tracking-tight text-[var(--glass-ink)]">{value}</p>
            {caption && <p className="mt-2 font-['Inter',sans-serif] text-[13px] text-[var(--glass-ink-muted)]">{caption}</p>}
            {children}
        </div>
    );
}
