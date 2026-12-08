import DateInput from '@/Components/DateInput';
import GradientStatTile from '@/Components/GradientStatTile';
import Pagination from '@/Components/Pagination';
import { BackLink, Button, Card, Disclosure, EmptyState, Field, FlashMessages, Page, Select, StatusBadge, useConfirm } from '@/Components/ui';
import SearchInput from '@/Components/SearchInput';
import AuthenticatedLayout from '@/Layouts/AuthenticatedLayout';
import useMediaQuery from '@/useMediaQuery';
import { ArrowDownTrayIcon, BanknotesIcon, ChevronRightIcon, ClockIcon, DocumentTextIcon, ExclamationTriangleIcon, PlusIcon, ScaleIcon, TrashIcon } from '@heroicons/react/24/outline';
import { Link, router } from '@inertiajs/react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

// The list is paginated at the database level (InvoiceController@index): what's on screen is one page of the
// filtered set, the totals bar above it and the Export button below both cover the WHOLE filtered set regardless
// of which page is open. Search/grade/status all round-trip to the server (so a page can never show results that
// don't match what the totals say), debounced the same way the other "quick find" screens in this app are.

const FREQUENCIES = ['annual', 'termly', 'monthly', 'one_time'];
const STATUSES = ['unpaid', 'partially_paid', 'paid', 'waived'];
const money = (n) => Number(n).toLocaleString();

function OverdueBadge() {
    const { t } = useTranslation();

    return (
        <span className="inline-flex items-center gap-1 rounded-full border border-red-300 px-2.5 py-0.5 text-xs font-semibold text-red-700 dark:border-red-800 dark:text-red-400">
            <ClockIcon className="h-3.5 w-3.5" aria-hidden="true" />
            {t('invoices.overdue_badge')}
        </span>
    );
}

/** A bill as a tappable card -- the phone version of one table row. */
function InvoiceCard({ i, canManage, checked, onToggle }) {
    const { t } = useTranslation();

    return (
        <Card className="!p-0" data-testid="invoice-row">
            <div className="flex items-stretch">
                {canManage && (
                    <label className="flex w-14 shrink-0 cursor-pointer items-center justify-center border-r border-stone-200 dark:border-stone-700">
                        <input
                            type="checkbox"
                            aria-label={t('invoices.select_one', { number: i.invoice_number })}
                            checked={checked}
                            onChange={onToggle}
                            className="h-6 w-6 rounded-md border-stone-400 text-brand-700 focus:ring-brand-600"
                        />
                    </label>
                )}
                <Link href={route('invoices.show', i.id)} className="flex min-w-0 flex-1 items-center gap-3 p-4">
                    <span className="min-w-0 flex-1 space-y-1">
                        <span className="block truncate text-lg font-semibold text-stone-900 dark:text-stone-100">{i.student}</span>
                        <span className="block text-sm text-stone-600 dark:text-stone-400">
                            {[i.grade, i.period, t(`invoices.freq_${i.frequency}`, i.frequency)].filter(Boolean).join(' · ')}
                        </span>
                        <span className="block text-base font-bold tabular-nums text-stone-900 dark:text-stone-100">
                            {Number(i.balance) > 0 ? t('invoices.card_balance', { amount: money(i.balance) }) : t('invoices.card_total', { amount: money(i.total) })}
                        </span>
                        <span className="flex flex-wrap items-center gap-1.5">
                            <StatusBadge status={i.status} />
                            {i.is_overdue && <OverdueBadge />}
                        </span>
                        <span className="block text-xs text-stone-500">
                            {i.invoice_number} · <span data-testid="invoice-sent-at">{t('invoices.card_sent', { date: i.sent_at })}</span>
                            {i.paid_at && <> · <span data-testid="invoice-paid-on">{t('invoices.card_paid_on', { date: i.paid_at })}</span></>}
                        </span>
                    </span>
                    <ChevronRightIcon className="h-6 w-6 shrink-0 text-stone-400" aria-hidden="true" />
                </Link>
            </div>
        </Card>
    );
}

export default function Index({ invoices, invoicesMeta, totals, grades, academicYears, selectedAcademicYearId, periods, canManage, filters }) {
    const { t } = useTranslation();
    const wide = useMediaQuery('(min-width: 1024px)');
    const [search, setSearch] = useState(filters?.q ?? '');
    const [gradeId, setGradeId] = useState(filters?.grade_id ?? '');
    const [status, setStatus] = useState(filters?.status ?? '');
    const [academicYearId, setAcademicYearId] = useState(filters?.academic_year_id ?? String(selectedAcademicYearId ?? ''));
    const [frequency, setFrequency] = useState(filters?.frequency ?? '');
    const [period, setPeriod] = useState(filters?.period ?? '');
    const [sentFrom, setSentFrom] = useState(filters?.sent_from ?? '');
    const [sentTo, setSentTo] = useState(filters?.sent_to ?? '');
    const [selected, setSelected] = useState([]);
    const [ask, confirmDialog] = useConfirm();

    // selection is page-local: switching filters/pages starts clean rather than carrying picks the
    // viewer can no longer see, which would make "delete selected" delete bills they can't verify
    useEffect(() => { setSelected([]); }, [invoices]);

    const toggleOne = (id) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
    const toggleAll = () => setSelected((s) => (s.length === invoices.length ? [] : invoices.map((i) => i.id)));

    const deleteSelected = async () => {
        const ok = await ask({
            title: t('invoices.delete_title', { count: selected.length }),
            body: <p>{t('invoices.delete_body')}</p>,
            confirmLabel: t('invoices.delete_confirm'),
            tone: 'danger',
        });
        if (ok) router.delete(route('invoices.destroy-many'), { data: { ids: selected } });
    };

    const go = (next, extra = {}) => {
        router.get(route('invoices.index'), {
            q: next.q ?? search,
            grade_id: next.gradeId ?? gradeId,
            status: next.status ?? status,
            academic_year_id: next.academicYearId ?? academicYearId,
            frequency: next.frequency ?? frequency,
            period: next.period ?? period,
            sent_from: next.sentFrom ?? sentFrom,
            sent_to: next.sentTo ?? sentTo,
            ...extra,
        }, { preserveState: true, preserveScroll: true, replace: true });
    };

    // typing is debounced so each keystroke doesn't fire its own request; dropdown changes apply immediately
    useEffect(() => {
        const handle = setTimeout(() => {
            if (search !== (filters?.q ?? '')) go({ q: search }, { page: 1 });
        }, 300);
        return () => clearTimeout(handle);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [search]);

    // changing the type (or the year) can make the previously chosen specific period stale -- e.g. picking
    // "Monthly" after a term was selected -- so it is cleared rather than silently filtering on a mismatch
    const chooseFrequency = (value) => {
        setFrequency(value);
        setPeriod('');
        go({ frequency: value, period: '' }, { page: 1 });
    };
    const chooseAcademicYear = (value) => {
        setAcademicYearId(value);
        setPeriod('');
        go({ academicYearId: value, period: '' }, { page: 1 });
    };

    const periodOptions = periods.filter((p) => !frequency || p.frequency === frequency);

    const exportUrl = route('invoices.export', {
        q: search || undefined,
        grade_id: gradeId || undefined,
        status: status || undefined,
        academic_year_id: academicYearId || undefined,
        frequency: frequency || undefined,
        period: period || undefined,
        sent_from: sentFrom || undefined,
        sent_to: sentTo || undefined,
    });

    const moreFiltersInUse = Boolean(frequency || period || sentFrom || sentTo);
    const th = 'px-4 py-3 text-left text-xs font-semibold uppercase tracking-wide text-stone-500';

    return (
        <AuthenticatedLayout header={<h2 className="text-lg font-semibold text-stone-800 dark:text-stone-200">{t('invoices.page_title')}</h2>}>
            <Page
                title={t('invoices.page_title')}
                description={t('invoices.page_desc')}
                width="full"
                back={<BackLink href={route('dashboard')}>{t('common.back')}</BackLink>}
                actions={
                    <Button as="a" href={exportUrl} variant="secondary" icon={ArrowDownTrayIcon}>{t('invoices.export')}</Button>
                }
            >
                <FlashMessages />

                <div>
                    <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
                        <GradientStatTile icon={DocumentTextIcon} label={t('invoices.stat_billed')} value={`${money(totals.net)} ETB`} color="blue" />
                        <GradientStatTile icon={BanknotesIcon} label={t('invoices.stat_collected')} value={`${money(totals.collected)} ETB`} color="green" />
                        <GradientStatTile icon={ScaleIcon} label={t('invoices.stat_outstanding')} value={`${money(totals.outstanding)} ETB`} color="amber" />
                        <GradientStatTile icon={ExclamationTriangleIcon} label={t('invoices.stat_waived')} value={`${money(totals.waived)} ETB`} color="red" />
                    </div>
                    <p className="mt-2 text-sm text-stone-500 dark:text-stone-400">
                        {t('invoices.totals_note', { count: totals.invoice_count, discount: money(totals.discount), refunded: money(totals.refunded) })}
                    </p>
                </div>

                {canManage && (
                    <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border-2 border-brand-200 bg-brand-50 p-4 dark:border-brand-800 dark:bg-brand-900/20">
                        <div>
                            <p className="text-lg font-semibold text-stone-900 dark:text-stone-100">{t('gen.index_title')}</p>
                            <p className="text-base text-stone-700 dark:text-stone-300">{t('gen.index_desc')}</p>
                        </div>
                        <div className="flex flex-wrap gap-2">
                            <Button as={Link} href={route('invoices.wizard')} icon={PlusIcon}>{t('gen.index_button')}</Button>
                            <Button as={Link} href={route('invoices.batches.index')} variant="secondary">{t('invoices.batches_button')}</Button>
                        </div>
                    </div>
                )}

                <Card className="space-y-4">
                    <SearchInput value={search} onChange={setSearch} placeholder={t('invoices.search_placeholder')} />
                    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                        {academicYears.length > 1 && (
                            <Field label={t('invoices.filter_year')}>
                                <Select value={academicYearId} onChange={(e) => chooseAcademicYear(e.target.value)} data-testid="filter-academic-year">
                                    {academicYears.map((y) => <option key={y.id} value={y.id}>{y.name}{y.is_current ? ` ${t('invoices.current_year')}` : ''}</option>)}
                                </Select>
                            </Field>
                        )}
                        <Field label={t('invoices.filter_grade')}>
                            <Select value={gradeId} onChange={(e) => { setGradeId(e.target.value); go({ gradeId: e.target.value }, { page: 1 }); }}>
                                <option value="">{t('invoices.all_grades')}</option>
                                {grades.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
                            </Select>
                        </Field>
                        <Field label={t('invoices.filter_status')}>
                            <Select value={status} onChange={(e) => { setStatus(e.target.value); go({ status: e.target.value }, { page: 1 }); }}>
                                <option value="">{t('invoices.all_statuses')}</option>
                                {STATUSES.map((s) => <option key={s} value={s}>{t(`status.${s}`)}</option>)}
                            </Select>
                        </Field>
                    </div>

                    <Disclosure title={t('invoices.more_filters')} description={t('invoices.more_filters_desc')} defaultOpen={moreFiltersInUse}>
                        <div className="grid gap-4 sm:grid-cols-2">
                            <Field label={t('invoices.filter_type')}>
                                <Select value={frequency} onChange={(e) => chooseFrequency(e.target.value)} data-testid="filter-frequency">
                                    <option value="">{t('invoices.all_types')}</option>
                                    {FREQUENCIES.map((f) => <option key={f} value={f}>{t(`invoices.freq_${f}`)}</option>)}
                                </Select>
                            </Field>
                            <Field label={t('invoices.filter_period')}>
                                <Select value={period} onChange={(e) => { setPeriod(e.target.value); go({ period: e.target.value }, { page: 1 }); }} data-testid="filter-period">
                                    <option value="">{t('invoices.all_periods')}</option>
                                    {periodOptions.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
                                </Select>
                            </Field>
                            <div>
                                <label htmlFor="sent-from" className="mb-2 block text-base font-medium text-stone-900 dark:text-stone-100">{t('invoices.sent_from')}</label>
                                <DateInput id="sent-from" value={sentFrom} max={sentTo || undefined} onChange={(v) => { setSentFrom(v); go({ sentFrom: v }, { page: 1 }); }} />
                            </div>
                            <div>
                                <label htmlFor="sent-to" className="mb-2 block text-base font-medium text-stone-900 dark:text-stone-100">{t('invoices.sent_to')}</label>
                                <DateInput id="sent-to" value={sentTo} min={sentFrom || undefined} onChange={(v) => { setSentTo(v); go({ sentTo: v }, { page: 1 }); }} />
                            </div>
                        </div>
                        {(sentFrom || sentTo) && (
                            <Button
                                variant="quiet"
                                size="md"
                                className="mt-3"
                                onClick={() => { setSentFrom(''); setSentTo(''); go({ sentFrom: '', sentTo: '' }, { page: 1 }); }}
                            >
                                {t('invoices.clear_dates')}
                            </Button>
                        )}
                    </Disclosure>
                </Card>

                {canManage && selected.length > 0 && (
                    <div className="sticky bottom-3 z-10 flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 border-red-200 bg-red-50 px-4 py-3 shadow-lg dark:border-red-800 dark:bg-red-900/40" data-testid="bulk-delete-bar">
                        <p className="text-base font-semibold text-red-900 dark:text-red-200">{t('invoices.selected_count', { count: selected.length })}</p>
                        <Button variant="danger" size="md" icon={TrashIcon} onClick={deleteSelected} data-testid="delete-selected">
                            {t('invoices.delete_selected')}
                        </Button>
                    </div>
                )}

                {invoices.length === 0 ? (
                    <Card>
                        <EmptyState icon={DocumentTextIcon} title={totals.invoice_count === 0 ? t('invoices.list_empty_year') : t('invoices.list_empty_search')} />
                    </Card>
                ) : !wide ? (
                    <div className="space-y-3">
                        {canManage && (
                            <label className="flex min-h-[48px] cursor-pointer items-center gap-3 px-1 text-base font-medium text-stone-700 dark:text-stone-300">
                                <input
                                    type="checkbox"
                                    checked={selected.length === invoices.length}
                                    onChange={toggleAll}
                                    className="h-6 w-6 rounded-md border-stone-400 text-brand-700 focus:ring-brand-600"
                                />
                                {t('invoices.select_all')}
                            </label>
                        )}
                        {invoices.map((i) => (
                            <InvoiceCard key={i.id} i={i} canManage={canManage} checked={selected.includes(i.id)} onToggle={() => toggleOne(i.id)} />
                        ))}
                    </div>
                ) : (
                    <Card className="!p-0 overflow-x-auto">
                        <table className="min-w-full divide-y divide-stone-200 dark:divide-stone-700">
                            <thead>
                                <tr>
                                    {canManage && (
                                        <th className="w-12 px-2 py-3">
                                            <label className="flex h-10 w-10 cursor-pointer items-center justify-center">
                                                <input
                                                    type="checkbox"
                                                    aria-label={t('invoices.select_all')}
                                                    checked={selected.length === invoices.length}
                                                    onChange={toggleAll}
                                                    className="h-5 w-5 rounded border-stone-400 text-brand-700 focus:ring-brand-600"
                                                />
                                            </label>
                                        </th>
                                    )}
                                    <th className={th}>{t('invoices.col_number')}</th>
                                    <th className={th}>{t('invoices.col_student')}</th>
                                    <th className={th}>{t('invoices.col_grade')}</th>
                                    <th className={th}>{t('invoices.col_period')}</th>
                                    <th className={`${th} text-right`}>{t('invoices.col_total')}</th>
                                    <th className={`${th} text-right`}>{t('invoices.col_paid')}</th>
                                    <th className={`${th} text-right`}>{t('invoices.col_balance')}</th>
                                    <th className={th}>{t('invoices.col_status')}</th>
                                    <th className={th}>{t('invoices.col_sent')}</th>
                                    <th className={th}>{t('invoices.col_paid_on')}</th>
                                    <th className="px-4 py-3" />
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-stone-200 dark:divide-stone-700">
                                {invoices.map((i) => (
                                    <tr
                                        key={i.id}
                                        data-testid="invoice-row"
                                        onClick={() => router.visit(route('invoices.show', i.id))}
                                        className="cursor-pointer hover:bg-brand-50/60 dark:hover:bg-stone-700/40"
                                    >
                                        {canManage && (
                                            <td className="px-2 py-2" onClick={(e) => e.stopPropagation()}>
                                                <label className="flex h-10 w-10 cursor-pointer items-center justify-center">
                                                    <input
                                                        type="checkbox"
                                                        aria-label={t('invoices.select_one', { number: i.invoice_number })}
                                                        checked={selected.includes(i.id)}
                                                        onChange={() => toggleOne(i.id)}
                                                        className="h-5 w-5 rounded border-stone-400 text-brand-700 focus:ring-brand-600"
                                                    />
                                                </label>
                                            </td>
                                        )}
                                        <td className="px-4 py-3 text-sm text-stone-500">{i.invoice_number}</td>
                                        <td className="px-4 py-3 text-sm font-medium text-stone-900 dark:text-stone-100">{i.student}</td>
                                        <td className="px-4 py-3 text-sm text-stone-600">{i.grade ?? '—'}</td>
                                        <td className="px-4 py-3 text-sm text-stone-600">
                                            {i.period}
                                            <span className="block text-xs text-stone-500">{t(`invoices.freq_${i.frequency}`, i.frequency)}</span>
                                        </td>
                                        <td className="tabular px-4 py-3 text-right text-sm text-stone-700 dark:text-stone-300">{money(i.total)}</td>
                                        <td className="tabular px-4 py-3 text-right text-sm text-stone-700 dark:text-stone-300">{money(i.paid)}</td>
                                        <td className="tabular px-4 py-3 text-right text-sm font-semibold text-stone-900 dark:text-stone-100">{money(i.balance)}</td>
                                        <td className="px-4 py-3 text-sm">
                                            <div className="flex flex-wrap items-center gap-1.5">
                                                <StatusBadge status={i.status} />
                                                {i.is_overdue && <OverdueBadge />}
                                            </div>
                                        </td>
                                        <td className="whitespace-nowrap px-4 py-3 text-sm text-stone-600" data-testid="invoice-sent-at">{i.sent_at}</td>
                                        <td className="px-4 py-3 text-sm text-stone-600" data-testid="invoice-paid-on">{i.paid_at ?? '—'}</td>
                                        <td className="px-4 py-3 text-right text-sm">
                                            <Link
                                                href={route('invoices.show', i.id)}
                                                onClick={(e) => e.stopPropagation()}
                                                className="inline-flex min-h-[40px] items-center rounded-lg px-3 font-semibold text-brand-700 hover:bg-brand-50 dark:text-brand-300"
                                            >
                                                {t('invoices.open_bill')}
                                            </Link>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </Card>
                )}

                <Pagination meta={invoicesMeta} onPageChange={(page) => go({}, { page })} />
            </Page>
            {confirmDialog}
        </AuthenticatedLayout>
    );
}
