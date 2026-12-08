import PrimaryButton from '@/Components/PrimaryButton';
import { buildNavSections } from '@/navigation';
import { Transition } from '@headlessui/react';
import { useForm, usePage } from '@inertiajs/react';
import { useTranslation } from 'react-i18next';

/**
 * A full-page alternative to the sidebar's own inline "Customize the menu" toggles (see
 * AuthenticatedLayout.jsx), for anyone who'd rather manage the whole list from one settings
 * screen than tap eye icons one at a time in a narrow rail. Both read and write the exact same
 * account-level preference (profile.sidebar_preferences / sidebar_hidden_items /
 * sidebar_hidden_sections), so a change made here or there shows up in the other immediately on
 * the next page load. Unchecking something does not dim it -- it removes it from the sidebar
 * entirely, the same way the inline toggle does, until it's checked again from here.
 */
export default function UpdateSidebarPreferencesForm({ className = '' }) {
    const { t } = useTranslation();
    const { auth } = usePage().props;
    const user = auth.user;

    const sections = buildNavSections({ role: auth.role, permissions: auth.permissions ?? [], t });

    const { data, setData, post, processing, recentlySuccessful } = useForm({
        hidden_items: user.sidebar_hidden_items ?? [],
        hidden_sections: user.sidebar_hidden_sections ?? [],
    });

    const toggleSection = (id) => {
        setData('hidden_sections', data.hidden_sections.includes(id) ? data.hidden_sections.filter((s) => s !== id) : [...data.hidden_sections, id]);
    };

    const toggleItem = (routeName) => {
        setData('hidden_items', data.hidden_items.includes(routeName) ? data.hidden_items.filter((r) => r !== routeName) : [...data.hidden_items, routeName]);
    };

    const submit = (e) => {
        e.preventDefault();
        post(route('profile.sidebar_preferences'), { preserveScroll: true });
    };

    return (
        <section className={className}>
            <header>
                <h2 className="text-lg font-medium text-stone-900 dark:text-stone-100">{t('profile.sidebar_prefs_title')}</h2>
                <p className="mt-1 text-sm text-stone-600 dark:text-stone-400">{t('profile.sidebar_prefs_desc')}</p>
            </header>

            <form onSubmit={submit} className="mt-6 space-y-4">
                {sections.map((section) => {
                    const sectionHidden = data.hidden_sections.includes(section.id);
                    const visibleItems = section.items.filter((item) => item.enabled);

                    return (
                        <div key={section.id ?? section.label} className="rounded-xl border border-stone-200 bg-white/70 p-3 dark:border-stone-700 dark:bg-stone-800/60">
                            <label className="flex min-h-[48px] cursor-pointer items-center gap-3 rounded-lg px-1 text-base font-semibold text-stone-800 dark:text-stone-200">
                                <input
                                    type="checkbox"
                                    checked={!sectionHidden}
                                    onChange={() => toggleSection(section.id)}
                                    className="h-5 w-5 shrink-0 rounded border-stone-400 text-brand-700 focus:ring-brand-600"
                                />
                                {section.label}
                                {sectionHidden && <span className="text-xs font-normal text-stone-400">{t('profile.sidebar_prefs_category_hidden')}</span>}
                            </label>
                            {visibleItems.length > 0 && (
                                <div className="ml-4 mt-1 grid grid-cols-1 gap-1 sm:ml-8 sm:grid-cols-2">
                                    {visibleItems.map((item) => (
                                        <label
                                            key={item.label}
                                            className={`flex min-h-[44px] items-center gap-3 rounded-lg px-1 text-base text-stone-700 dark:text-stone-300 ${sectionHidden ? 'opacity-50' : 'cursor-pointer'}`}
                                        >
                                            <input
                                                type="checkbox"
                                                disabled={sectionHidden}
                                                checked={!data.hidden_items.includes(item.route)}
                                                onChange={() => toggleItem(item.route)}
                                                className="h-5 w-5 shrink-0 rounded border-stone-400 text-brand-700 focus:ring-brand-600"
                                            />
                                            {item.label}
                                        </label>
                                    ))}
                                </div>
                            )}
                        </div>
                    );
                })}

                <div className="flex items-center gap-4">
                    <PrimaryButton disabled={processing}>{t('profile.save_button')}</PrimaryButton>

                    <Transition show={recentlySuccessful} enter="transition ease-in-out" enterFrom="opacity-0" leave="transition ease-in-out" leaveTo="opacity-0">
                        <p className="text-sm text-stone-600 dark:text-stone-400">{t('profile.saved')}</p>
                    </Transition>
                </div>
            </form>
        </section>
    );
}
