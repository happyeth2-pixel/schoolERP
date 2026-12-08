export default function Checkbox({ className = '', ...props }) {
    return (
        <input
            {...props}
            type="checkbox"
            className={
                'h-5 w-5 rounded border-stone-400 text-brand-700 focus:ring-brand-600 dark:border-stone-600 dark:bg-stone-900 dark:focus:ring-offset-stone-800 ' +
                className
            }
        />
    );
}
