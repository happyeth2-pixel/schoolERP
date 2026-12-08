export default function InputLabel({
    value,
    className = '',
    children,
    ...props
}) {
    return (
        <label
            {...props}
            className={
                `block text-base font-medium text-stone-900 dark:text-stone-100 ` +
                className
            }
        >
            {value ? value : children}
        </label>
    );
}
