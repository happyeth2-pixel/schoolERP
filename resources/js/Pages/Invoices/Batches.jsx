import Pagination from '@/Components/Pagination';
import { BackLink, Button, Card, CheckRow, EmptyState, Page, StatusBadge, useConfirm } from '@/Components/ui';
import AuthenticatedLayout from '@/Layouts/AuthenticatedLayout';
import { ClockIcon, DocumentPlusIcon } from '@heroicons/react/24/outline';
import { Head, Link, router } from '@inertiajs/react';
import { useTranslation } from 'react-i18next';

const STATUS_TONE = { completed: 'success', no_invoices: 'neutral', blocked: 'warning', failed: 'danger' };

// "Which bills were generated, when, for which classes, how much, and did it work" -- every Create Bills
// run, success or not (see BillingBatchController). A blocked/failed run shows its own explanation instead
// of just vanishing, which is exactly the thing a registrar most needs to see after something goes wrong.
// Cancelled runs are kept forever (same "never delete money history" rule as a cancelled invoice) but
// hidden by default so re-running "All Classes" after a cancel doesn't bury the list in old entries --
// the toggle below brings them all back.
export default function Batches({ batches, pagination, filters }) {
    const { t } = useTranslation();
    const [ask, confirmDialog] = useConfirm();

    const cancel = async (batch) => {
        const ok = await ask({
            title: t('batches.cancel_title', { count: batch.invoices_created }),
            body: (
                <p>{t('batches.cancel_body')}</p>
            ),
            confirmLabel: t('batches.cancel'),
            tone: 'danger',
        });
        if (ok) router.post(route('invoices.batches.cancel', batch.generation_batch_id), {}, { preserveScroll: true });
    };

    return (
        <AuthenticatedLayout header={<h2 className="text-lg font-semibold text-stone-800 dark:text-stone-200">{t('batches.title')}</h2>}>
            <Head title={t('batches.title')} />
            <Page
                title={t('batches.title')}
                description={t('batches.desc')}
                back={<BackLink href={route('invoices.index')}>{t('batches.back')}</BackLink>}
                actions={<Button as={Link} href={route('invoices.wizard')} icon={DocumentPlusIcon}>{t('batches.create')}</Button>}
            >
                <div className="mb-4">
                    <CheckRow
                        id="show_cancelled"
                        label={t('batches.show_cancelled')}
                        hint={t('batches.show_cancelled_hint')}
                        checked={filters.show_cancelled}
                        onChange={(checked) => router.get(route('invoices.batches.index'), { ...(filters.status ? { status: filters.status } : {}), show_cancelled: checked ? 1 : 0 }, { preserveScroll: true })}
                    />
                </div>

                {batches.length === 0 ? (
                    <Card><EmptyState icon={ClockIcon} title={t('batches.empty_title')} description={t('batches.empty_desc')} /></Card>
                ) : (
                    <div className="space-y-3">
                        {batches.map((b) => (
                            <Card key={b.id} data-testid="batch-row">
                                <div className="flex flex-wrap items-start justify-between gap-3">
                                    <div className="min-w-0">
                                        <div className="flex flex-wrap items-center gap-2">
                                            <p className="text-base font-semibold text-stone-900 dark:text-stone-100">{b.scope_label}</p>
                                            <StatusBadge tone={STATUS_TONE[b.status]} label={t(`batches.status_${b.status}`)} />
                                            {b.cancelled && <StatusBadge tone="neutral" label={t('batches.cancelled_by', { name: b.cancelled_by })} />}
                                        </div>
                                        <p className="text-sm text-stone-500 dark:text-stone-400">
                                            {b.created_at} · {t('batches.by', { name: b.initiated_by })} · {b.branch} · {b.academic_year}
                                        </p>
                                        {b.message && (
                                            <p className="mt-2 text-sm text-amber-800 dark:text-amber-300">{b.message}</p>
                                        )}
                                    </div>
                                    <div className="text-right">
                                        <p className="text-xl font-bold text-stone-900 dark:text-stone-100">{b.invoices_created}</p>
                                        <p className="text-sm text-stone-500 dark:text-stone-400">{t('batches.bills', { count: b.invoices_created, amount: b.total_amount.toLocaleString(undefined, { minimumFractionDigits: 2 }) })}</p>
                                    </div>
                                </div>
                                {b.can_cancel && (
                                    <div className="mt-3 border-t border-stone-200 pt-3 dark:border-stone-700">
                                        <Button size="md" variant="quiet" onClick={() => cancel(b)}>{t('batches.cancel')}</Button>
                                    </div>
                                )}
                            </Card>
                        ))}
                    </div>
                )}

                <div className="mt-4">
                    <Pagination meta={pagination} onPageChange={(page) => router.get(route('invoices.batches.index'), { page }, { preserveScroll: true, preserveState: true })} />
                </div>
            </Page>
            {confirmDialog}
        </AuthenticatedLayout>
    );
}
