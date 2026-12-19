import { ActionTile, BackLink, Button, Card, ChoiceGroup, FlashMessages, Page, StatusBadge } from '@/Components/ui';
import AuthenticatedLayout from '@/Layouts/AuthenticatedLayout';
import { applySchoolTheme } from '@/theme';
import { CheckIcon, SparklesIcon } from '@heroicons/react/24/outline';
import { useForm, usePage } from '@inertiajs/react';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';

const HEX = /^#[0-9A-Fa-f]{6}$/;

/** One colour: the system colour picker plus the code typed by hand (e.g. #1D4ED8). */
function ColourField({ id, label, hint, value, onChange }) {
    return (
        <div>
            <label htmlFor={id} className="block text-base font-semibold text-stone-900 dark:text-stone-100">{label}</label>
            <p className="mt-0.5 text-sm text-stone-600 dark:text-stone-400">{hint}</p>
            <div className="mt-2 flex items-center gap-3">
                <input
                    type="color"
                    aria-label={label}
                    value={HEX.test(value) ? value : '#000000'}
                    onChange={(e) => onChange(e.target.value.toUpperCase())}
                    className="h-14 w-20 shrink-0 cursor-pointer rounded-xl border-2 border-stone-300 bg-white p-1 dark:border-stone-600"
                />
                <input
                    id={id}
                    value={value}
                    onChange={(e) => onChange(e.target.value.trim().toUpperCase())}
                    maxLength={7}
                    spellCheck={false}
                    className={`min-h-[48px] w-36 rounded-lg border-2 bg-white px-3 font-mono text-base uppercase text-stone-900 dark:bg-stone-900 dark:text-stone-100 ${HEX.test(value) ? 'border-stone-300 dark:border-stone-600' : 'border-red-500'}`}
                />
            </div>
        </div>
    );
}

// Settings > Appearance (owner only, see AppearanceController). Every change is previewed on the WHOLE
// screen straight away -- the menu, buttons and tiles all switch -- so the owner judges the real thing, not
// a swatch. Leaving without saving puts the school's saved colours back.
export default function Appearance({ current, defaults, presets }) {
    const { t } = useTranslation();
    const { theme } = usePage().props;
    const { data, setData, patch, processing, isDirty } = useForm({ primary: current.primary, secondary: current.secondary, mode: current.mode });
    const saved = useRef(theme);
    saved.current = theme;

    // live preview: ask the server for the shades (the one place that makes them) and apply them to the page
    useEffect(() => {
        if (!HEX.test(data.primary) || !HEX.test(data.secondary)) return undefined;
        // what is already on screen needs no preview
        if (data.primary === current.primary && data.secondary === current.secondary && saved.current?.primary === current.primary) {
            applySchoolTheme(saved.current);
            return undefined;
        }
        const ctrl = new AbortController();
        const handle = setTimeout(() => {
            fetch(route('appearance.preview'), {
                method: 'POST',
                signal: ctrl.signal,
                credentials: 'same-origin',
                headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-XSRF-TOKEN': decodeURIComponent((document.cookie.match(/XSRF-TOKEN=([^;]+)/) || [])[1] ?? '') },
                body: JSON.stringify({ primary: data.primary, secondary: data.secondary }),
            })
                .then((r) => (r.ok ? r.json() : null))
                .then((json) => { if (json) applySchoolTheme({ vars: json.vars, mode: saved.current?.mode }); })
                .catch(() => {});
        }, 150);
        return () => { clearTimeout(handle); ctrl.abort(); };
    }, [data.primary, data.secondary]);

    // leaving the page: back to whatever is saved
    useEffect(() => () => applySchoolTheme(saved.current), []);

    const pick = (p) => setData((d) => ({ ...d, primary: p.primary, secondary: p.secondary }));
    const isPreset = (p) => p.primary === data.primary && p.secondary === data.secondary;
    const valid = HEX.test(data.primary) && HEX.test(data.secondary);
    const save = () => patch(route('appearance.update'), { preserveScroll: true });

    return (
        <AuthenticatedLayout header={<h2 className="text-lg font-semibold text-stone-800 dark:text-stone-200">{t('appearance.title')}</h2>}>
            <Page title={t('appearance.title')} description={t('appearance.desc')} back={<BackLink href={route('dashboard')}>{t('common.back')}</BackLink>}>
                <div className="mb-4"><FlashMessages /></div>

                <Card className="mb-6">
                    <h3 className="text-lg font-semibold text-stone-900 dark:text-stone-100">{t('appearance.ready_made')}</h3>
                    <p className="mt-1 text-sm text-stone-600 dark:text-stone-400">{t('appearance.ready_made_hint')}</p>
                    <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4" role="radiogroup" aria-label={t('appearance.ready_made')}>
                        {presets.map((p) => (
                            <button
                                key={p.key}
                                type="button"
                                role="radio"
                                aria-checked={isPreset(p)}
                                onClick={() => pick(p)}
                                data-testid={`preset-${p.key}`}
                                className={`relative flex min-h-[88px] flex-col items-start justify-between rounded-2xl border-2 p-3 text-start transition ${isPreset(p) ? 'border-brand-700 ring-2 ring-brand-700/30' : 'border-stone-200 hover:border-stone-400 dark:border-stone-700'} bg-white dark:bg-stone-800`}
                            >
                                <span className="flex gap-1.5" aria-hidden="true">
                                    <span className="h-8 w-8 rounded-lg" style={{ background: p.primary }} />
                                    <span className="h-8 w-8 rounded-lg" style={{ background: p.secondary }} />
                                </span>
                                <span className="mt-2 text-sm font-semibold text-stone-900 dark:text-stone-100">{t(`appearance.preset_${p.key}`)}</span>
                                {isPreset(p) && <CheckIcon className="absolute right-2 top-2 h-5 w-5 text-brand-700 dark:text-brand-300" aria-hidden="true" />}
                            </button>
                        ))}
                    </div>
                </Card>

                <Card className="mb-6">
                    <h3 className="text-lg font-semibold text-stone-900 dark:text-stone-100">{t('appearance.own_colours')}</h3>
                    <div className="mt-4 grid gap-6 sm:grid-cols-2">
                        <ColourField id="primary" label={t('appearance.primary')} hint={t('appearance.primary_hint')} value={data.primary} onChange={(v) => setData('primary', v)} />
                        <ColourField id="secondary" label={t('appearance.secondary')} hint={t('appearance.secondary_hint')} value={data.secondary} onChange={(v) => setData('secondary', v)} />
                    </div>
                    <p className="mt-4 text-sm text-stone-600 dark:text-stone-400">{t('appearance.readable_note')}</p>
                </Card>

                <Card className="mb-6" data-testid="appearance-preview">
                    <h3 className="text-lg font-semibold text-stone-900 dark:text-stone-100">{t('appearance.preview')}</h3>
                    <p className="mt-1 text-sm text-stone-600 dark:text-stone-400">{t('appearance.preview_hint')}</p>
                    <div className="mt-4 grid gap-4 sm:grid-cols-2">
                        <ActionTile icon={SparklesIcon} href="#appearance-preview" onClick={(e) => e.preventDefault()} title={t('appearance.sample_tile')} description={t('appearance.sample_tile_desc')} />
                        <div className="space-y-3">
                            <div className="flex flex-wrap gap-3">
                                <Button type="button">{t('appearance.sample_button')}</Button>
                                <Button type="button" variant="secondary">{t('appearance.sample_button2')}</Button>
                            </div>
                            <p className="text-base font-semibold text-gold-600 dark:text-gold-300">{t('appearance.sample_accent')}</p>
                            <StatusBadge tone="success" label={t('appearance.sample_badge')} />
                        </div>
                    </div>
                </Card>

                <Card className="mb-6">
                    <ChoiceGroup
                        heading={t('appearance.mode')}
                        value={data.mode}
                        onChange={(v) => setData('mode', v)}
                        options={['user', 'light', 'dark'].map((m) => ({ value: m, label: t(`appearance.mode_${m}`), hint: t(`appearance.mode_${m}_hint`) }))}
                    />
                </Card>

                <div className="sticky bottom-0 -mx-4 flex flex-wrap items-center gap-3 border-t border-stone-200 bg-white/95 px-4 py-3 backdrop-blur dark:border-stone-700 dark:bg-stone-900/95 sm:static sm:mx-0 sm:border-0 sm:bg-transparent sm:p-0">
                    <Button onClick={save} busy={processing} disabled={!valid || !isDirty} data-testid="appearance-save">{t('appearance.save')}</Button>
                    <Button variant="quiet" onClick={() => setData((d) => ({ ...d, primary: defaults.primary, secondary: defaults.secondary }))}>{t('appearance.reset')}</Button>
                </div>
            </Page>
        </AuthenticatedLayout>
    );
}
