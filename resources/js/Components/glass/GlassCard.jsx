// The warm-glass counterpart to Components/ui/Layout.jsx's <Card> -- identical props (children,
// className, as), so a page can switch container implementations without touching its own markup.
export function GlassCard({ children, className = '', as: Tag = 'div', ...props }) {
    return (
        <Tag {...props} className={`rounded-2xl border border-[var(--glass-border)] bg-[var(--glass-surface)] p-5 shadow-[0_1px_2px_rgba(20,54,40,0.06)] backdrop-blur-md sm:p-6 ${className}`}>
            {children}
        </Tag>
    );
}
