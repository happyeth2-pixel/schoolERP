// A flat stat-tile card with a thin, meaningful colour accent on its leading edge -- NOT a tilting /
// glowing card (that earlier effect was removed: a dashboard number that rocks under the pointer is a
// decoration, not information). The accent itself still carries real meaning in most of its call sites
// (green/amber/red = good/warning/bad, read from an actual rate -- see Dashboard.jsx's glowFor()), so it
// stays, just as a 4px border instead of a diffuse gradient wash across the whole tile. The name is kept
// to avoid touching every import; what it renders no longer has anything "3D" about it.
// Only good/warning/bad get a coloured edge; the purely decorative names all draw the one brand edge,
// so a page full of numbers isn't a rainbow.
const ACCENT = {
    green: 'border-l-emerald-500',
    amber: 'border-l-amber-500',
    red: 'border-l-red-500',
    blue: 'border-l-brand-600',
    indigo: 'border-l-brand-600',
    purple: 'border-l-brand-600',
    gray: 'border-l-stone-300 dark:border-l-stone-600',
};

export default function Card3D({ children, glow = 'gray', className = '', as: Tag = 'div', ...props }) {
    return (
        <Tag
            {...props}
            className={`rounded-2xl border border-white/80 border-l-4 bg-white/85 shadow-[0_1px_3px_rgba(20,54,40,0.07)] backdrop-blur-md dark:border-stone-700 ${ACCENT[glow] ?? ACCENT.gray} dark:bg-stone-800/85 ${className}`}
        >
            {children}
        </Tag>
    );
}
